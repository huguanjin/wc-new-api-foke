package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupBusinessInquiryOptions(t *testing.T) *gorm.DB {
	t.Helper()
	previousDB := DB
	common.OptionMapRWMutex.Lock()
	previousOptions := common.OptionMap
	common.OptionMap = map[string]string{}
	common.OptionMapRWMutex.Unlock()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() {
		DB = previousDB
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		require.NoError(t, sqlDB.Close())
	})
	require.NoError(t, db.AutoMigrate(&Option{}))
	DB = db
	return db
}

func TestBusinessInquiryEmailNotificationSnapshotAndReload(t *testing.T) {
	db := setupBusinessInquiryOptions(t)
	config, err := GetBusinessInquiryEmailNotification()
	require.NoError(t, err)
	assert.False(t, config.Enabled)
	assert.Equal(t, []string{}, config.Recipients)

	const value = `{"enabled":true,"recipients":[" First@example.org ","first@EXAMPLE.org","second@example.org"]}`
	require.NoError(t, UpdateOptionsBulk(map[string]string{BusinessInquiryEmailNotificationOptionKey: value}))
	common.OptionMapRWMutex.Lock()
	delete(common.OptionMap, BusinessInquiryEmailNotificationOptionKey)
	common.OptionMapRWMutex.Unlock()
	loadOptionsFromDatabase()
	config, err = GetBusinessInquiryEmailNotification()
	require.NoError(t, err)
	assert.True(t, config.Enabled)
	require.Equal(t, []string{"First@example.org", "second@example.org"}, config.Recipients)
	config.Recipients[0] = "changed@example.org"
	again, err := GetBusinessInquiryEmailNotification()
	require.NoError(t, err)
	assert.Equal(t, []string{"First@example.org", "second@example.org"}, again.Recipients)

	for _, invalid := range []string{"", "{", "null", `{"enabled":true}`, `{"enabled":true,"recipients":[]}`, `{"enabled":false,"recipients":["invalid"]}`} {
		t.Run(invalid, func(t *testing.T) {
			require.NoError(t, db.Save(&Option{Key: BusinessInquiryEmailNotificationOptionKey, Value: invalid}).Error)
			loadOptionsFromDatabase()
			config, err := GetBusinessInquiryEmailNotification()
			require.Error(t, err)
			assert.False(t, config.Enabled)
			assert.Equal(t, []string{}, config.Recipients)
		})
	}
}

func TestBusinessInquiryEmailNotificationRejectsInvalidOptionWrites(t *testing.T) {
	db := setupBusinessInquiryOptions(t)
	const original = `{"enabled":false,"recipients":[]}`
	require.NoError(t, UpdateOptionsBulk(map[string]string{BusinessInquiryEmailNotificationOptionKey: original}))
	for _, update := range []struct {
		name string
		call func(string) error
	}{
		{"single", func(value string) error { return UpdateOption(BusinessInquiryEmailNotificationOptionKey, value) }},
		{"bulk", func(value string) error {
			return UpdateOptionsBulk(map[string]string{BusinessInquiryEmailNotificationOptionKey: value})
		}},
	} {
		t.Run(update.name, func(t *testing.T) {
			require.Error(t, update.call(`{"enabled":true,"recipients":["First <first@example.org>"]}`))
			var stored Option
			require.NoError(t, db.First(&stored, &Option{Key: BusinessInquiryEmailNotificationOptionKey}).Error)
			assert.Equal(t, original, stored.Value)
			config, err := GetBusinessInquiryEmailNotification()
			require.NoError(t, err)
			assert.Equal(t, BusinessInquiryEmailNotification{Recipients: []string{}}, config)
		})
	}
}
