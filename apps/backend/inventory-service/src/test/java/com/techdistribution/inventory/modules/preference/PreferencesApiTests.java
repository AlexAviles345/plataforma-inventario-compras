package com.techdistribution.inventory.modules.preference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.techdistribution.inventory.support.IntegrationTest;
import com.techdistribution.inventory.support.Tokens;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class PreferencesApiTests extends IntegrationTest {

    private static final String PREFERENCES = "/api/inventory/me/preferences";

    @Test
    void returnsDefaultsWhenNothingWasSaved() throws Exception {
        perform(get(PREFERENCES), "")
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.theme").value("system"))
                .andExpect(jsonPath("$.data.updatedAt").doesNotExist());
    }

    @Test
    void savesAndReplacesTheThemeOfTheAuthenticatedUser() throws Exception {
        perform(put(PREFERENCES), "{\"theme\":\"dark\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.theme").value("dark"))
                .andExpect(jsonPath("$.data.updatedAt").isString());
        perform(put(PREFERENCES), "{\"theme\":\"light\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.theme").value("light"));

        perform(get(PREFERENCES), "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.theme").value("light"))
                .andExpect(jsonPath("$.data.updatedAt").isString());
        assertThat(jdbc.sql("SELECT theme FROM user_preferences WHERE user_id = UUID_TO_BIN(:id)")
                .param("id", Tokens.MANAGER_ID.toString()).query(String.class).list())
                .containsExactly("light");
    }

    @Test
    void rejectsUnknownThemesAndFields() throws Exception {
        perform(put(PREFERENCES), "{\"theme\":\"blue\",\"x\":1}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.details[?(@.field == 'theme')].code").value("INVALID_THEME"))
                .andExpect(jsonPath("$.details[?(@.field == 'x')].code").value("UNKNOWN_FIELD"));
        perform(put(PREFERENCES), "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details[0].code").value("REQUIRED"));
        perform(put(PREFERENCES), "[]")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details[0].code").value("INVALID_BODY"));
        assertThat(jdbc.sql("SELECT COUNT(*) FROM user_preferences").query(Long.class).single()).isZero();
    }

    @Test
    void requiresAnInventoryToken() throws Exception {
        mockMvc.perform(get(PREFERENCES)).andExpect(status().isUnauthorized());
        mockMvc.perform(get(PREFERENCES)
                        .header("Authorization", Tokens.bearer(Tokens.sign(Tokens.claims("PURCHASES_AGENT", "PURCHASES")))))
                .andExpect(status().isForbidden());
    }

    private ResultActions perform(MockHttpServletRequestBuilder request, String json) throws Exception {
        return mockMvc.perform(request.header("Authorization", Tokens.bearer(Tokens.manager()))
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
