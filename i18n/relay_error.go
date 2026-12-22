package i18n

import (
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
)

var groupReference = regexp.MustCompile(`(?i)[分群][组組]|\bgroups?\b|\bgroup_(?:name|id)\b`)
var relayStatusPrefix = regexp.MustCompile(`^(?:status_code=)?([45][0-9]{2})[,，]`)

// PublicRelayMessage also handles older log records with a status_code prefix.
// A provider can repeat its routing details in the reason or a nested error,
// so never reuse fragments of a message that identifies a group.
func PublicRelayMessage(c *gin.Context, status int, message string) string {
	if status == 0 {
		if match := relayStatusPrefix.FindStringSubmatch(message); match != nil {
			status, _ = strconv.Atoi(match[1])
		}
	}
	if status != http.StatusTooManyRequests && !groupReference.MatchString(message) {
		return message
	}
	lang := StatedLang(c)
	if lang == "" {
		switch {
		case strings.Contains(message, "分组"), strings.Contains(message, "群组"):
			lang = LangZhCN
		case strings.Contains(message, "分組"), strings.Contains(message, "群組"):
			lang = LangZhTW
		}
	}
	if status == http.StatusTooManyRequests {
		return Translate(lang, MsgRelayGroupUpstreamSaturated)
	}
	key := MsgRelayGroupUnavailable
	if status == http.StatusServiceUnavailable || strings.Contains(message, "无可用渠道") ||
		strings.Contains(message, "無可用管道") || strings.Contains(strings.ToLower(message), "no available channel") {
		key = MsgRelayNoPublicChannel
	}
	reason := Translate(lang, key)
	if status < 400 || status > 599 {
		return reason
	}
	return Translate(lang, MsgRelayStatusReason, map[string]any{"Status": status, "Reason": reason})
}

// PublicRelayError is for client output only. The protocol-specific error may
// retain the original message and metadata even after SetMessage.
func PublicRelayError(c *gin.Context, apiErr *types.NewAPIError) *types.NewAPIError {
	if apiErr == nil {
		return nil
	}
	message := apiErr.Error()
	switch original := apiErr.RelayError.(type) {
	case types.OpenAIError:
		if groupReference.MatchString(original.Message) {
			message = original.Message
		}
	case types.ClaudeError:
		if groupReference.MatchString(original.Message) {
			message = original.Message
		}
	}
	public := PublicRelayMessage(c, apiErr.StatusCode, message)
	if public == message && apiErr.StatusCode != http.StatusTooManyRequests {
		return apiErr
	}
	code := "upstream_error"
	if apiErr.StatusCode == http.StatusTooManyRequests {
		code = "rate_limit_error"
	}
	return types.WithOpenAIError(types.OpenAIError{Message: public, Type: code, Code: code}, apiErr.StatusCode)
}
