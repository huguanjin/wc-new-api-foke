package model

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
)

type BusinessInquiry struct {
	ID              int    `json:"id" gorm:"primaryKey"`
	UserID          int    `json:"user_id"`
	Username        string `json:"username"`
	CreatedAt       int64  `json:"created_at" gorm:"autoCreateTime"`
	BusinessDetails `gorm:"embedded"`
}

type BusinessDetails struct {
	Cooperation string `json:"cooperation" binding:"oneof=supplier purchase partnership"`
	Name        string `json:"name" binding:"required,max=80"`
	Email       string `json:"email" binding:"required,email,max=254"`
	Description string `json:"description" binding:"required,max=2000" gorm:"type:text"`
	Company     string `json:"company" binding:"max=120"`
	Contact     string `json:"contact" binding:"max=160"`
}

func (inquiry *BusinessInquiry) Insert() error {
	return DB.Create(inquiry).Error
}

func GetBusinessInquiries(offset, limit int) ([]BusinessInquiry, int64, error) {
	var items []BusinessInquiry
	var total int64
	if err := DB.Model(&BusinessInquiry{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	err := DB.Order("id DESC").Offset(offset).Limit(limit).Find(&items).Error
	return items, total, err
}

const BusinessInquiryEmailNotificationOptionKey = "BusinessInquiryEmailNotification"

type BusinessInquiryEmailNotification struct {
	Enabled    bool     `json:"enabled"`
	Recipients []string `json:"recipients"`
}

func ParseBusinessInquiryEmailNotification(data []byte) (BusinessInquiryEmailNotification, error) {
	disabled := BusinessInquiryEmailNotification{Recipients: []string{}}
	var fields map[string]json.RawMessage
	if err := common.Unmarshal(data, &fields); err != nil || len(fields) != 2 ||
		common.GetJsonType(fields["enabled"]) != "boolean" || common.GetJsonType(fields["recipients"]) != "array" {
		return disabled, errors.New("必须且只能提供 enabled 布尔值和 recipients 邮箱数组")
	}
	var config BusinessInquiryEmailNotification
	if err := common.Unmarshal(data, &config); err != nil {
		return disabled, errors.New("recipients 必须为邮箱字符串数组")
	}
	// 去重前限制提交项数，重复项也计入上限。
	if len(config.Recipients) > 20 {
		return disabled, errors.New("收件人最多为 20 项（含重复项）")
	}
	recipients := make([]string, 0, len(config.Recipients))
	seen := make(map[string]bool, len(config.Recipients))
	for i, value := range config.Recipients {
		recipient := strings.TrimSpace(value)
		address, err := mail.ParseAddress(recipient)
		if strings.ContainsAny(value, "\r\n") || utf8.RuneCountInString(recipient) > 254 || strings.ContainsAny(recipient, ";,") ||
			err != nil || address.Name != "" || address.Address != recipient {
			return disabled, fmt.Errorf("第 %d 项必须为不超过 254 字符的单个裸邮箱地址", i+1)
		}
		key := strings.ToLower(recipient)
		if !seen[key] {
			seen[key] = true
			recipients = append(recipients, recipient)
		}
	}
	if config.Enabled && len(recipients) == 0 {
		return disabled, errors.New("开启通知时至少需要一个收件邮箱")
	}
	config.Recipients = recipients
	return config, nil
}

func GetBusinessInquiryEmailNotification() (BusinessInquiryEmailNotification, error) {
	common.OptionMapRWMutex.RLock()
	value, exists := common.OptionMap[BusinessInquiryEmailNotificationOptionKey]
	common.OptionMapRWMutex.RUnlock()
	if !exists {
		return BusinessInquiryEmailNotification{Recipients: []string{}}, nil
	}
	return ParseBusinessInquiryEmailNotification([]byte(value))
}
