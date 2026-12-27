package controller

import (
	"bufio"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"mime"
	"net"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"net/textproto"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type businessInquiryResponse struct {
	Success bool            `json:"success"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

func setupBusinessInquiryController(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{
		NowFunc: func() time.Time { return time.Date(2026, 12, 27, 8, 9, 10, 0, time.UTC) },
	})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	previousDB := model.DB
	common.OptionMapRWMutex.Lock()
	previousOptions := common.OptionMap
	common.OptionMap = map[string]string{}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		model.DB = previousDB
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		require.NoError(t, sqlDB.Close())
	})
	require.NoError(t, db.AutoMigrate(&model.BusinessInquiry{}, &model.Option{}))
	model.DB = db
	return db
}

func requestBusinessInquiry(t *testing.T, handler gin.HandlerFunc, method, path, body string) businessInquiryResponse {
	t.Helper()
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(method, path, strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	handler(c)
	require.Equal(t, http.StatusOK, w.Code)
	var result businessInquiryResponse
	require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
	return result
}

func waitBusinessInquiryEmails(t *testing.T) {
	t.Helper()
	timeout := time.NewTimer(5 * time.Second)
	defer timeout.Stop()
	for gopool.WorkerCount() != 0 {
		select {
		case <-timeout.C:
			require.FailNow(t, "business inquiry email worker did not finish")
		default:
			runtime.Gosched()
		}
	}
}

func TestBusinessInquiry(t *testing.T) {
	setupBusinessInquiryController(t)
	const body = `{"user_id":1,"username":"forged","name":" Lee ","email":"lee@example.org","description":"API","cooperation":"purchase","contact":"123","company":"Example"}`
	submit := func(input string, loggedIn bool) bool {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("POST", "/api/business-inquiries", strings.NewReader(input))
		if loggedIn {
			c.Set("id", 42)
			c.Set("username", "member")
		}
		CreateBusinessInquiry(c)
		var response businessInquiryResponse
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &response))
		return response.Success
	}
	for _, invalid := range []string{strings.Replace(body, " Lee ", "   ", 1), strings.Replace(body, "purchase", "other", 1), strings.Replace(body, "lee@example.org", "invalid", 1)} {
		assert.False(t, submit(invalid, false))
	}
	require.True(t, submit(body, false))
	require.True(t, submit(body, true))
	for page, username := range map[string]string{"1": "member", "2": ""} {
		result := requestBusinessInquiry(t, ListBusinessInquiries, http.MethodGet, "/api/business-inquiries?page_size=1&p="+page, "")
		require.True(t, result.Success)
		var data struct {
			Total int
			Items []model.BusinessInquiry
		}
		require.NoError(t, common.Unmarshal(result.Data, &data))
		require.Equal(t, 2, data.Total)
		require.Len(t, data.Items, 1)
		item := data.Items[0]
		assert.Equal(t, username, item.Username)
		assert.Equal(t, map[string]int{"1": 42, "2": 0}[page], item.UserID)
		assert.Equal(t, "Lee", item.Name)
		assert.Equal(t, "123", item.Contact)
		assert.Positive(t, item.CreatedAt)
	}
}

func TestBusinessInquiryEmailNotificationHTTPValidation(t *testing.T) {
	db := setupBusinessInquiryController(t)
	const path = "/api/business-inquiries/email-notification"
	get := requestBusinessInquiry(t, GetBusinessInquiryEmailNotification, http.MethodGet, path, "")
	require.True(t, get.Success)
	assert.JSONEq(t, `{"enabled":false,"recipients":[]}`, string(get.Data))

	put := requestBusinessInquiry(t, UpdateBusinessInquiryEmailNotification, http.MethodPut, path,
		`{"enabled":true,"recipients":[" First@example.org ","first@EXAMPLE.org","second@example.org"]}`)
	require.True(t, put.Success)
	const normalized = `{"enabled":true,"recipients":["First@example.org","second@example.org"]}`
	assert.JSONEq(t, normalized, string(put.Data))
	get = requestBusinessInquiry(t, GetBusinessInquiryEmailNotification, http.MethodGet, path, "")
	require.True(t, get.Success)
	assert.JSONEq(t, normalized, string(get.Data))
	var stored model.Option
	require.NoError(t, db.First(&stored, &model.Option{Key: model.BusinessInquiryEmailNotificationOptionKey}).Error)
	assert.JSONEq(t, normalized, stored.Value)

	for name, body := range map[string]string{
		"malformed":          `{`,
		"trailing JSON":      `{"enabled":false,"recipients":[]} {}`,
		"null":               `null`,
		"array":              `[]`,
		"missing fields":     `{}`,
		"missing enabled":    `{"recipients":[]}`,
		"missing recipients": `{"enabled":false}`,
		"null enabled":       `{"enabled":null,"recipients":[]}`,
		"string enabled":     `{"enabled":"true","recipients":[]}`,
		"number enabled":     `{"enabled":1,"recipients":[]}`,
		"null recipients":    `{"enabled":false,"recipients":null}`,
		"string recipients":  `{"enabled":false,"recipients":"first@example.org"}`,
		"object recipients":  `{"enabled":false,"recipients":{}}`,
		"null entry":         `{"enabled":false,"recipients":[null]}`,
		"number entry":       `{"enabled":false,"recipients":[1]}`,
		"object entry":       `{"enabled":false,"recipients":[{}]}`,
		"empty enabled":      `{"enabled":true,"recipients":[]}`,
		"blank entry":        `{"enabled":false,"recipients":["  "]}`,
		"invalid disabled":   `{"enabled":false,"recipients":["not-an-email"]}`,
		"display name":       `{"enabled":true,"recipients":["First <first@example.org>"]}`,
		"angle address":      `{"enabled":true,"recipients":["<first@example.org>"]}`,
		"comment":            `{"enabled":true,"recipients":["first@example.org (First)"]}`,
		"comma list":         `{"enabled":true,"recipients":["first@example.org,second@example.org"]}`,
		"semicolon list":     `{"enabled":true,"recipients":["first@example.org;second@example.org"]}`,
		"CRLF":               `{"enabled":true,"recipients":["first@example.org\r\nBcc: second@example.org"]}`,
		"trimmed CRLF":       `{"enabled":true,"recipients":["\r\nfirst@example.org"]}`,
		"arbitrary option":   `{"enabled":false,"recipients":[],"key":"SMTPServer"}`,
		"SMTP configuration": `{"enabled":false,"recipients":[],"SMTPServer":"host"}`,
		"twenty one entries": `{"enabled":true,"recipients":[` + strings.Repeat(`"first@example.org",`, 20) + `"first@example.org"]}`,
		"oversized body":     `{"enabled":false,"recipients":[]}` + strings.Repeat(" ", 32<<10),
	} {
		t.Run(name, func(t *testing.T) {
			result := requestBusinessInquiry(t, UpdateBusinessInquiryEmailNotification, http.MethodPut, path, body)
			require.False(t, result.Success)
			assert.NotEmpty(t, result.Message)
			get := requestBusinessInquiry(t, GetBusinessInquiryEmailNotification, http.MethodGet, path, "")
			require.True(t, get.Success)
			assert.JSONEq(t, normalized, string(get.Data))
			var stored model.Option
			require.NoError(t, db.First(&stored, &model.Option{Key: model.BusinessInquiryEmailNotificationOptionKey}).Error)
			assert.JSONEq(t, normalized, stored.Value)
		})
	}

	maxAddress := strings.Repeat("a", 64) + "@" + strings.Repeat("b", 63) + "." + strings.Repeat("c", 63) + "." + strings.Repeat("d", 57) + ".org"
	require.Len(t, maxAddress, 254)
	for _, tc := range []struct {
		name       string
		recipients []string
		success    bool
	}{
		{"254 characters after trim", []string{" " + maxAddress + " "}, true},
		{"255 characters", []string{"a" + maxAddress}, false},
		{"254 Unicode characters", []string{strings.ReplaceAll(maxAddress, "d", "域")}, true},
		{"255 Unicode characters", []string{"域" + strings.ReplaceAll(maxAddress, "d", "域")}, false},
		{"twenty entries", strings.Split(strings.Repeat("same@example.org,", 19)+"same@example.org", ","), true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body, err := common.Marshal(model.BusinessInquiryEmailNotification{Enabled: true, Recipients: tc.recipients})
			require.NoError(t, err)
			result := requestBusinessInquiry(t, UpdateBusinessInquiryEmailNotification, http.MethodPut, path, string(body))
			assert.Equal(t, tc.success, result.Success, result.Message)
		})
	}
	put = requestBusinessInquiry(t, UpdateBusinessInquiryEmailNotification, http.MethodPut, path, `{"enabled":false,"recipients":[]}`)
	require.True(t, put.Success)
	assert.JSONEq(t, `{"enabled":false,"recipients":[]}`, string(put.Data))
	get = requestBusinessInquiry(t, GetBusinessInquiryEmailNotification, http.MethodGet, path, "")
	assert.JSONEq(t, `{"enabled":false,"recipients":[]}`, string(get.Data))
	var count int64
	require.NoError(t, db.Model(&model.Option{}).Count(&count).Error)
	assert.EqualValues(t, 1, count)
}

func TestBusinessInquiryEmailNotificationPersistenceFailure(t *testing.T) {
	for _, existing := range []bool{false, true} {
		t.Run(fmt.Sprintf("existing=%t", existing), func(t *testing.T) {
			db := setupBusinessInquiryController(t)
			if existing {
				require.NoError(t, model.UpdateOptionsBulk(map[string]string{
					model.BusinessInquiryEmailNotificationOptionKey: `{"enabled":false,"recipients":["old@example.org"]}`,
				}))
			}
			before, err := model.GetBusinessInquiryEmailNotification()
			require.NoError(t, err)
			require.NoError(t, db.Exec("PRAGMA query_only = ON").Error)
			result := requestBusinessInquiry(t, UpdateBusinessInquiryEmailNotification, http.MethodPut, "/api/business-inquiries/email-notification",
				`{"enabled":true,"recipients":["new@example.org"]}`)
			assert.False(t, result.Success)
			require.NoError(t, db.Exec("PRAGMA query_only = OFF").Error)
			after, err := model.GetBusinessInquiryEmailNotification()
			require.NoError(t, err)
			assert.Equal(t, before, after)
			var options []model.Option
			require.NoError(t, db.Find(&options).Error)
			if existing {
				require.Len(t, options, 1)
				assert.JSONEq(t, `{"enabled":false,"recipients":["old@example.org"]}`, options[0].Value)
			} else {
				assert.Empty(t, options)
			}
			get := requestBusinessInquiry(t, GetBusinessInquiryEmailNotification, http.MethodGet, "/api/business-inquiries/email-notification", "")
			require.True(t, get.Success)
			var readback model.BusinessInquiryEmailNotification
			require.NoError(t, common.Unmarshal(get.Data, &readback))
			assert.Equal(t, before, readback)
		})
	}
}

func TestBusinessInquiryDoesNotNotifyWithoutSavedEnabledInquiry(t *testing.T) {
	for _, tc := range []struct {
		name         string
		config       string
		failInsert   bool
		validRequest bool
	}{
		{"missing config", "", false, true},
		{"disabled", `{"enabled":false,"recipients":["first@example.org"]}`, false, true},
		{"bad config", `{"enabled":true,"recipients":["bad"]}`, false, true},
		{"insert failed", `{"enabled":true,"recipients":["first@example.org"]}`, true, true},
		{"invalid submission", `{"enabled":true,"recipients":["first@example.org"]}`, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := setupBusinessInquiryController(t)
			if tc.config != "" {
				common.OptionMapRWMutex.Lock()
				common.OptionMap[model.BusinessInquiryEmailNotificationOptionKey] = tc.config
				common.OptionMapRWMutex.Unlock()
			}
			var calls atomic.Int32
			previousSend := sendBusinessInquiryEmail
			sendBusinessInquiryEmail = func(string, string, string) error {
				calls.Add(1)
				return nil
			}
			t.Cleanup(func() {
				waitBusinessInquiryEmails(t)
				sendBusinessInquiryEmail = previousSend
			})
			if tc.failInsert {
				require.NoError(t, db.Exec("PRAGMA query_only = ON").Error)
			}
			body := `{"name":"Lee","email":"lee@example.org","description":"API","cooperation":"supplier"}`
			if !tc.validRequest {
				body = `{}`
			}
			result := requestBusinessInquiry(t, CreateBusinessInquiry, http.MethodPost, "/api/business-inquiries", body)
			assert.Equal(t, !tc.failInsert && tc.validRequest, result.Success)
			waitBusinessInquiryEmails(t)
			assert.Zero(t, calls.Load())
			var count int64
			require.NoError(t, db.Model(&model.BusinessInquiry{}).Count(&count).Error)
			if tc.failInsert || !tc.validRequest {
				assert.Zero(t, count)
			} else {
				assert.EqualValues(t, 1, count)
			}
			if tc.name == "bad config" {
				get := requestBusinessInquiry(t, GetBusinessInquiryEmailNotification, http.MethodGet, "/api/business-inquiries/email-notification", "")
				assert.False(t, get.Success)
				assert.NotContains(t, get.Message, "bad")
			}
		})
	}
}

type businessInquirySMTPMessage struct {
	From       string
	Recipients []string
	Data       string
}

func serveBusinessInquirySMTP(conn net.Conn, messages chan<- businessInquirySMTPMessage) error {
	defer conn.Close()
	if err := conn.SetDeadline(time.Now().Add(5 * time.Second)); err != nil {
		return err
	}
	protocol := textproto.NewConn(conn)
	if err := protocol.PrintfLine("220 local.test ESMTP"); err != nil {
		return err
	}
	var message businessInquirySMTPMessage
	for {
		line, err := protocol.ReadLine()
		if err != nil {
			return err
		}
		switch {
		case strings.HasPrefix(line, "EHLO"), strings.HasPrefix(line, "HELO"):
			err = protocol.PrintfLine("250 local.test")
		case strings.HasPrefix(line, "MAIL FROM:"):
			message.From = strings.TrimPrefix(line, "MAIL FROM:")
			err = protocol.PrintfLine("250 sender ok")
		case strings.HasPrefix(line, "RCPT TO:"):
			message.Recipients = append(message.Recipients, strings.TrimPrefix(line, "RCPT TO:"))
			if line == "RCPT TO:<first@example.org>" {
				messages <- message
				return protocol.PrintfLine("550 recipient rejected for test")
			}
			err = protocol.PrintfLine("250 recipient ok")
		case line == "DATA":
			if err = protocol.PrintfLine("354 send data"); err != nil {
				return err
			}
			data, readErr := protocol.ReadDotBytes()
			if readErr != nil {
				return readErr
			}
			message.Data = string(data)
			messages <- message
			err = protocol.PrintfLine("250 accepted")
		case line == "QUIT":
			return protocol.PrintfLine("221 bye")
		default:
			return fmt.Errorf("unexpected SMTP command %q", line)
		}
		if err != nil {
			return err
		}
	}
}

func TestBusinessInquirySavedBeforeAsyncSMTPAndFailureIsolated(t *testing.T) {
	db := setupBusinessInquiryController(t)
	require.NoError(t, model.UpdateOptionsBulk(map[string]string{
		model.BusinessInquiryEmailNotificationOptionKey: `{"enabled":true,"recipients":["first@example.org","second@example.org"]}`,
	}))
	previousServer, previousPort := common.SMTPServer, common.SMTPPort
	previousSSL, previousSTARTTLS := common.SMTPSSLEnabled, common.SMTPStartTLSEnabled
	previousAccount, previousFrom, previousToken := common.SMTPAccount, common.SMTPFrom, common.SMTPToken
	previousSystemName := common.SystemName
	t.Cleanup(func() {
		common.SMTPServer, common.SMTPPort = previousServer, previousPort
		common.SMTPSSLEnabled, common.SMTPStartTLSEnabled = previousSSL, previousSTARTTLS
		common.SMTPAccount, common.SMTPFrom, common.SMTPToken = previousAccount, previousFrom, previousToken
		common.SystemName = previousSystemName
	})
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	common.SMTPServer = "127.0.0.1"
	common.SMTPPort = listener.Addr().(*net.TCPAddr).Port
	common.SMTPSSLEnabled, common.SMTPStartTLSEnabled = false, false
	common.SMTPAccount, common.SMTPToken = "", ""
	common.SMTPFrom, common.SystemName = "sender@example.org", "Test System"
	messages := make(chan businessInquirySMTPMessage, 4)
	serverErrors := make(chan error, 4)
	serverDone := make(chan struct{})
	go func() {
		defer close(serverDone)
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			if err := serveBusinessInquirySMTP(conn, messages); err != nil {
				serverErrors <- err
			}
		}
	}()
	t.Cleanup(func() {
		require.NoError(t, listener.Close())
		<-serverDone
		close(serverErrors)
		for err := range serverErrors {
			assert.NoError(t, err)
		}
	})

	entered := make(chan struct{})
	release := make(chan struct{})
	var releaseOnce sync.Once
	type deliveryResult struct {
		recipient string
		err       error
	}
	deliveries := make(chan deliveryResult, 4)
	previousSend := sendBusinessInquiryEmail
	sendBusinessInquiryEmail = func(subject, recipient, content string) error {
		if recipient == "first@example.org" {
			close(entered)
			<-release
		}
		err := common.SendEmail(subject, recipient, content)
		deliveries <- deliveryResult{recipient: recipient, err: err}
		return err
	}
	t.Cleanup(func() {
		releaseOnce.Do(func() { close(release) })
		waitBusinessInquiryEmails(t)
		sendBusinessInquiryEmail = previousSend
	})

	details := model.BusinessDetails{
		Cooperation: "partnership", Name: `<img src=x onerror="alert(1)">`, Email: "visitor&quote'@example.org",
		Contact: `<script>contact('&')</script>`, Company: `<b>Company & "Co"</b>`,
		Description: strings.Repeat("Complete requirements & details\n", 50) + `<script>alert("end")</script>`,
	}
	body, err := common.Marshal(details)
	require.NoError(t, err)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/business-inquiries", strings.NewReader(string(body)))
	requestDone := make(chan struct{})
	go func() {
		CreateBusinessInquiry(c)
		close(requestDone)
	}()
	t.Cleanup(func() {
		releaseOnce.Do(func() { close(release) })
		<-requestDone
	})
	select {
	case <-requestDone:
	case <-time.After(5 * time.Second):
		require.FailNow(t, "submission waited for SMTP instead of returning asynchronously")
	}
	var response businessInquiryResponse
	require.NoError(t, common.Unmarshal(w.Body.Bytes(), &response))
	require.True(t, response.Success, w.Body.String())
	select {
	case <-entered:
	case <-time.After(5 * time.Second):
		require.FailNow(t, "notification did not reach SMTP boundary")
	}
	var saved model.BusinessInquiry
	require.NoError(t, db.First(&saved).Error)
	assert.Equal(t, details, saved.BusinessDetails)
	assert.Positive(t, saved.ID)
	assert.Equal(t, int64(1798358950), saved.CreatedAt)

	// 后续配置变更和请求上下文复用不能改变已经排入后台的快照。
	require.NoError(t, model.UpdateOptionsBulk(map[string]string{
		model.BusinessInquiryEmailNotificationOptionKey: `{"enabled":false,"recipients":[]}`,
	}))
	c.Request = httptest.NewRequest(http.MethodPost, "/other", strings.NewReader(`{}`))
	c.Set("username", "changed")
	releaseOnce.Do(func() { close(release) })
	waitBusinessInquiryEmails(t)
	require.Len(t, deliveries, 2)
	firstResult, secondResult := <-deliveries, <-deliveries
	assert.Equal(t, "first@example.org", firstResult.recipient)
	assert.Error(t, firstResult.err)
	assert.Equal(t, "second@example.org", secondResult.recipient)
	assert.NoError(t, secondResult.err)
	require.Len(t, messages, 2)
	firstMessage, secondMessage := <-messages, <-messages
	assert.Equal(t, []string{"<first@example.org>"}, firstMessage.Recipients)
	assert.Empty(t, firstMessage.Data)
	assert.Equal(t, []string{"<second@example.org>"}, secondMessage.Recipients)
	assert.Equal(t, "<sender@example.org>", secondMessage.From)
	message, err := mail.ReadMessage(bufio.NewReader(strings.NewReader(secondMessage.Data)))
	require.NoError(t, err)
	assert.Equal(t, "second@example.org", message.Header.Get("To"))
	assert.Equal(t, "Test System <sender@example.org>", message.Header.Get("From"))
	assert.Empty(t, message.Header.Get("Cc"))
	assert.Empty(t, message.Header.Get("Bcc"))
	assert.Empty(t, message.Header.Get("Reply-To"))
	subject, err := new(mime.WordDecoder).DecodeHeader(message.Header.Get("Subject"))
	require.NoError(t, err)
	assert.Equal(t, fmt.Sprintf("合作邀请通知 #%d", saved.ID), subject)
	content, err := io.ReadAll(message.Body)
	require.NoError(t, err)
	assert.Contains(t, string(content), "合作伙伴 / partnership")
	assert.Contains(t, string(content), "2026-12-27T08:09:10Z")
	for _, input := range []string{details.Name, details.Email, details.Contact, details.Company, details.Description} {
		assert.Contains(t, string(content), html.EscapeString(input))
		assert.NotContains(t, string(content), input)
	}
	assert.NotContains(t, string(content), "<script>")
	assert.NotContains(t, string(content), "<img")
	var count int64
	require.NoError(t, db.Model(&model.BusinessInquiry{}).Count(&count).Error)
	assert.EqualValues(t, 1, count)
	assert.True(t, response.Success)
}
