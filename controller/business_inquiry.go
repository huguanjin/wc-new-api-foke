package controller

import (
	"fmt"
	"html"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

var sendBusinessInquiryEmail = common.SendEmail

func CreateBusinessInquiry(c *gin.Context) {
	var details model.BusinessDetails
	if err := c.ShouldBindJSON(&details); err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	details.Name = strings.TrimSpace(details.Name)
	details.Description = strings.TrimSpace(details.Description)
	details.Company = strings.TrimSpace(details.Company)
	details.Contact = strings.TrimSpace(details.Contact)
	if details.Name == "" || details.Description == "" {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	inquiry := model.BusinessInquiry{BusinessDetails: details, UserID: c.GetInt("id"), Username: c.GetString("username")}
	if err := inquiry.Insert(); err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	notifyBusinessInquiry(inquiry)
	common.ApiSuccess(c, nil)
}

func notifyBusinessInquiry(inquiry model.BusinessInquiry) {
	config, err := model.GetBusinessInquiryEmailNotification()
	if err != nil {
		common.SysError(fmt.Sprintf("business inquiry %d: invalid email notification configuration", inquiry.ID))
		return
	}
	if !config.Enabled {
		return
	}
	gopool.Go(func() {
		cooperation := map[string]string{
			"supplier":    "供应商合作 / supplier",
			"purchase":    "采购合作 / purchase",
			"partnership": "合作伙伴 / partnership",
		}[inquiry.Cooperation]
		subject := fmt.Sprintf("合作邀请通知 #%d", inquiry.ID)
		content := fmt.Sprintf("<h2>合作邀请 #%d</h2><p>合作类型：%s</p><p>姓名：%s</p><p>邮箱：%s</p><p>联系方式：%s</p><p>公司：%s</p><p>提交时间：%s</p><p>需求全文：</p><pre style=\"white-space:pre-wrap\">%s</pre>",
			inquiry.ID, html.EscapeString(cooperation), html.EscapeString(inquiry.Name), html.EscapeString(inquiry.Email),
			html.EscapeString(inquiry.Contact), html.EscapeString(inquiry.Company),
			time.Unix(inquiry.CreatedAt, 0).UTC().Format(time.RFC3339), html.EscapeString(inquiry.Description))
		for i, recipient := range config.Recipients {
			if err := sendBusinessInquiryEmail(subject, recipient, content); err != nil {
				// SMTP 错误可能包含邮箱或正文，仅记录邀请编号和收件人序号。
				common.SysError(fmt.Sprintf("business inquiry %d: email notification failed for recipient %d", inquiry.ID, i+1))
			}
		}
	})
}

func GetBusinessInquiryEmailNotification(c *gin.Context) {
	config, err := model.GetBusinessInquiryEmailNotification()
	if err != nil {
		common.ApiErrorMsg(c, "合作邀请邮件通知配置无效，请重新保存")
		return
	}
	common.ApiSuccess(c, config)
}

func UpdateBusinessInquiryEmailNotification(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32<<10)
	data, err := io.ReadAll(c.Request.Body)
	if err != nil {
		common.ApiErrorMsg(c, "请求体无效或超过 32 KiB")
		return
	}
	config, err := model.ParseBusinessInquiryEmailNotification(data)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	value, err := common.Marshal(config)
	if err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	if err := model.UpdateOptionsBulk(map[string]string{model.BusinessInquiryEmailNotificationOptionKey: string(value)}); err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	common.ApiSuccess(c, config)
}

func ListBusinessInquiries(c *gin.Context) {
	page := common.GetPageQuery(c)
	if page.Page < 1 || page.PageSize < 1 {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	items, total, err := model.GetBusinessInquiries(page.GetStartIdx(), page.GetPageSize())
	if err != nil {
		common.ApiErrorI18n(c, i18n.MsgDatabaseError)
		return
	}
	page.SetItems(items)
	page.SetTotal(int(total))
	common.ApiSuccess(c, page)
}
