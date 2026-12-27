package router

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strings"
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

func setupBusinessInquiryRoutes(t *testing.T, config string) (*gin.Engine, *gorm.DB, map[int]string) {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	previousDB, previousLogDB, previousRedis := model.DB, model.LOG_DB, common.RedisEnabled
	previousGlobalLimit, previousCriticalLimit := common.GlobalApiRateLimitEnable, common.CriticalRateLimitEnable
	common.OptionMapRWMutex.Lock()
	previousOptions := common.OptionMap
	common.OptionMap = map[string]string{"HeaderNavModules": config}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		timeout := time.NewTimer(5 * time.Second)
		defer timeout.Stop()
		for gopool.WorkerCount() != 0 {
			select {
			case <-timeout.C:
				require.FailNow(t, "business inquiry route background work did not finish")
			default:
				runtime.Gosched()
			}
		}
		model.DB, model.LOG_DB, common.RedisEnabled = previousDB, previousLogDB, previousRedis
		common.GlobalApiRateLimitEnable, common.CriticalRateLimitEnable = previousGlobalLimit, previousCriticalLimit
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		require.NoError(t, sqlDB.Close())
	})
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.BusinessInquiry{}, &model.Option{}, &model.Log{}))
	model.DB, model.LOG_DB, common.RedisEnabled = db, db, false
	common.GlobalApiRateLimitEnable, common.CriticalRateLimitEnable = false, false

	tokens := map[int]string{
		common.RoleCommonUser: "business-member-pat",
		common.RoleAdminUser:  "business-admin-pat",
		common.RoleRootUser:   "business-root-pat",
	}
	for role, token := range tokens {
		user := model.User{
			Username: token, Password: "unused-password-hash", Role: role,
			Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1, AffCode: token,
		}
		user.SetAccessToken(token)
		require.NoError(t, db.Create(&user).Error)
	}
	engine := gin.New()
	SetApiRouter(engine)
	return engine, db, tokens
}

func TestBusinessInquiryCreateHonorsNavigationAccess(t *testing.T) {
	for _, tc := range []struct {
		name       string
		config     string
		role       int
		wantStatus int
	}{
		{"default public guest", "", 0, http.StatusOK},
		{"public guest", `{"business":{"enabled":true,"requireAuth":false}}`, 0, http.StatusOK},
		{"public member attribution", `{"business":{"enabled":true,"requireAuth":false}}`, common.RoleCommonUser, http.StatusOK},
		{"disabled guest", `{"business":{"enabled":false,"requireAuth":false}}`, 0, http.StatusForbidden},
		{"disabled admin", `{"business":{"enabled":false,"requireAuth":true}}`, common.RoleAdminUser, http.StatusForbidden},
		{"login required guest", `{"business":{"enabled":true,"requireAuth":true}}`, 0, http.StatusUnauthorized},
		{"login required member", `{"business":{"enabled":true,"requireAuth":true}}`, common.RoleCommonUser, http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			engine, db, tokens := setupBusinessInquiryRoutes(t, tc.config)
			body := `{"user_id":999,"username":"forged","name":"Lee","email":"lee@example.org","description":"API access","cooperation":"purchase"}`
			request := httptest.NewRequest(http.MethodPost, "/api/business-inquiries", strings.NewReader(body))
			request.Header.Set("Content-Type", "application/json")
			if tc.role != 0 {
				request.Header.Set("Authorization", "Bearer "+tokens[tc.role])
			}
			response := httptest.NewRecorder()
			engine.ServeHTTP(response, request)
			assert.Equal(t, tc.wantStatus, response.Code, response.Body.String())

			var inquiries []model.BusinessInquiry
			require.NoError(t, db.Find(&inquiries).Error)
			if tc.wantStatus != http.StatusOK {
				assert.Empty(t, inquiries)
				return
			}
			require.Len(t, inquiries, 1)
			assert.Equal(t, "Lee", inquiries[0].Name)
			if tc.role == 0 {
				assert.Zero(t, inquiries[0].UserID)
				assert.Empty(t, inquiries[0].Username)
			} else {
				assert.Positive(t, inquiries[0].UserID)
				assert.Equal(t, tokens[tc.role], inquiries[0].Username)
			}
		})
	}
}

func TestBusinessInquiryListKeepsAdminAccessWhenNavigationDisabled(t *testing.T) {
	engine, db, tokens := setupBusinessInquiryRoutes(t, `{"business":{"enabled":false,"requireAuth":true}}`)
	inquiry := model.BusinessInquiry{BusinessDetails: model.BusinessDetails{
		Name: "Existing inquiry", Email: "existing@example.org", Description: "Keep history", Cooperation: "purchase",
	}}
	require.NoError(t, db.Create(&inquiry).Error)
	for _, tc := range []struct {
		name       string
		role       int
		wantStatus int
	}{
		{"guest", 0, http.StatusUnauthorized},
		{"member", common.RoleCommonUser, http.StatusForbidden},
		{"admin", common.RoleAdminUser, http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/api/business-inquiries", nil)
			if tc.role != 0 {
				request.Header.Set("Authorization", "Bearer "+tokens[tc.role])
			}
			response := httptest.NewRecorder()
			engine.ServeHTTP(response, request)
			assert.Equal(t, tc.wantStatus, response.Code, response.Body.String())
			if tc.role == common.RoleAdminUser {
				var result struct {
					Success bool `json:"success"`
					Data    struct {
						Total int                     `json:"total"`
						Items []model.BusinessInquiry `json:"items"`
					} `json:"data"`
				}
				require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
				assert.True(t, result.Success)
				assert.Equal(t, 1, result.Data.Total)
				require.Len(t, result.Data.Items, 1)
				assert.Equal(t, inquiry.ID, result.Data.Items[0].ID)
			}
		})
	}
}

func requestBusinessInquiryRoute(engine *gin.Engine, method, path, body, token string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	response := httptest.NewRecorder()
	engine.ServeHTTP(response, request)
	return response
}

func TestBusinessInquiryEmailNotificationAdminAccessAndCacheControl(t *testing.T) {
	engine, db, tokens := setupBusinessInquiryRoutes(t, `{"business":{"enabled":false,"requireAuth":true}}`)
	const saved = `{"enabled":true,"recipients":["Manager@example.org"]}`
	require.NoError(t, model.UpdateOptionsBulk(map[string]string{model.BusinessInquiryEmailNotificationOptionKey: saved}))
	for _, tc := range []struct {
		name       string
		role       int
		wantStatus int
	}{
		{"guest", 0, http.StatusUnauthorized},
		{"member", common.RoleCommonUser, http.StatusForbidden},
		{"admin", common.RoleAdminUser, http.StatusOK},
		{"root", common.RoleRootUser, http.StatusOK},
	} {
		for _, method := range []string{http.MethodGet, http.MethodPut} {
			t.Run(tc.name+"/"+method, func(t *testing.T) {
				response := requestBusinessInquiryRoute(engine, method, "/api/business-inquiries/email-notification",
					`{"enabled":true,"recipients":[" Manager@example.org ","manager@EXAMPLE.org"]}`, tokens[tc.role])
				require.Equal(t, tc.wantStatus, response.Code, response.Body.String())
				var result struct {
					Success bool            `json:"success"`
					Data    json.RawMessage `json:"data"`
				}
				require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
				if tc.wantStatus == http.StatusOK {
					require.True(t, result.Success, response.Body.String())
					assert.JSONEq(t, saved, string(result.Data))
					assert.Equal(t, "no-store, no-cache, must-revalidate, private, max-age=0", response.Header().Get("Cache-Control"))
					assert.Equal(t, "no-cache", response.Header().Get("Pragma"))
					assert.Equal(t, "0", response.Header().Get("Expires"))
				} else {
					assert.False(t, result.Success)
					assert.Empty(t, result.Data)
					assert.NotContains(t, response.Body.String(), "Manager@example.org")
				}
				var stored model.Option
				require.NoError(t, db.First(&stored, &model.Option{Key: model.BusinessInquiryEmailNotificationOptionKey}).Error)
				assert.JSONEq(t, saved, stored.Value)
			})
		}
	}
}

func TestBusinessInquiryEmailNotificationIsolatedFromGlobalOptionsAndPublicResponses(t *testing.T) {
	const navigation = `{"business":{"enabled":false,"requireAuth":true}}`
	const saved = `{"enabled":true,"recipients":["private-manager@example.org"]}`
	engine, db, tokens := setupBusinessInquiryRoutes(t, navigation)
	require.NoError(t, model.UpdateOptionsBulk(map[string]string{
		model.BusinessInquiryEmailNotificationOptionKey: saved,
		"HomePageContent": "original home",
	}))
	for _, tc := range []struct {
		name       string
		role       int
		wantStatus int
	}{
		{"guest", 0, http.StatusUnauthorized},
		{"member", common.RoleCommonUser, http.StatusForbidden},
		{"admin", common.RoleAdminUser, http.StatusForbidden},
		{"root", common.RoleRootUser, http.StatusOK},
	} {
		for _, method := range []string{http.MethodGet, http.MethodPut} {
			t.Run(tc.name+"/"+method, func(t *testing.T) {
				response := requestBusinessInquiryRoute(engine, method, "/api/option/", `{"key":"HomePageContent","value":"visible home"}`, tokens[tc.role])
				require.Equal(t, tc.wantStatus, response.Code, response.Body.String())
				var result struct {
					Success bool `json:"success"`
				}
				require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
				assert.Equal(t, tc.wantStatus == http.StatusOK, result.Success)
				assert.NotContains(t, response.Body.String(), model.BusinessInquiryEmailNotificationOptionKey)
				assert.NotContains(t, response.Body.String(), "private-manager@example.org")
				if tc.wantStatus != http.StatusOK {
					common.OptionMapRWMutex.RLock()
					home := common.OptionMap["HomePageContent"]
					common.OptionMapRWMutex.RUnlock()
					assert.Equal(t, "original home", home)
				}
			})
		}
	}
	for _, value := range []any{
		`{"enabled":false,"recipients":[]}`,
		`{"enabled":true,"recipients":["bad"]}`,
		map[string]any{"enabled": false, "recipients": []string{}},
	} {
		body, err := common.Marshal(map[string]any{"key": model.BusinessInquiryEmailNotificationOptionKey, "value": value})
		require.NoError(t, err)
		response := requestBusinessInquiryRoute(engine, http.MethodPut, "/api/option/", string(body), tokens[common.RoleRootUser])
		require.Equal(t, http.StatusOK, response.Code)
		var result struct {
			Success bool   `json:"success"`
			Message string `json:"message"`
		}
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
		assert.False(t, result.Success)
		assert.NotEmpty(t, result.Message)
		var stored model.Option
		require.NoError(t, db.First(&stored, &model.Option{Key: model.BusinessInquiryEmailNotificationOptionKey}).Error)
		assert.JSONEq(t, saved, stored.Value)
		config, err := model.GetBusinessInquiryEmailNotification()
		require.NoError(t, err)
		assert.Equal(t, model.BusinessInquiryEmailNotification{Enabled: true, Recipients: []string{"private-manager@example.org"}}, config)
	}
	for _, path := range []string{"/api/status", "/api/home_page_content", "/api/home_page_hero_content", "/api/home_page_model_carousel_content"} {
		t.Run(path, func(t *testing.T) {
			response := requestBusinessInquiryRoute(engine, http.MethodGet, path, "", "")
			require.Equal(t, http.StatusOK, response.Code)
			var result struct {
				Success bool            `json:"success"`
				Data    json.RawMessage `json:"data"`
			}
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
			assert.True(t, result.Success)
			assert.NotContains(t, response.Body.String(), model.BusinessInquiryEmailNotificationOptionKey)
			assert.NotContains(t, response.Body.String(), "private-manager@example.org")
			if path == "/api/status" {
				var status struct {
					HeaderNavModules string `json:"HeaderNavModules"`
				}
				require.NoError(t, common.Unmarshal(result.Data, &status))
				assert.JSONEq(t, navigation, status.HeaderNavModules)
			}
			if path == "/api/home_page_content" {
				assert.JSONEq(t, `"visible home"`, string(result.Data))
			}
		})
	}
}
