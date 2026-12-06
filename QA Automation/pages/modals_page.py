from selenium.webdriver.common.by import By

from pages.base_page import BasePage


class AboutModalPage(BasePage):
    """Page Object для модального окна «О проекте»."""

    POLLUTANT_CARDS = (By.CSS_SELECTOR, ".modal-content .pollutant-card")
    AQI_ITEMS = (By.CSS_SELECTOR, ".modal-content .aqi-modal-item")

    def is_open(self) -> bool:
        return self.is_visible(self.by_testid("about-modal-card"))

    def get_pollutant_cards_count(self) -> int:
        return len(self.driver.find_elements(*self.POLLUTANT_CARDS))

    def get_aqi_scale_items_count(self) -> int:
        return len(self.driver.find_elements(*self.AQI_ITEMS))

    def close_by_button(self):
        self.click_testid("about-modal-close-btn")
        self.wait_invisible(self.by_testid("modal-overlay"))

    def close_by_overlay(self):
        overlay = self.wait_visible(self.by_testid("modal-overlay"))
        self.driver.execute_script("arguments[0].click();", overlay)
        self.wait_invisible(self.by_testid("modal-overlay"))


class SettingsModalPage(BasePage):
    """Page Object для модального окна настроек (тема, маскот, цветовая слепота)."""

    COLORBLIND_TYPES = ("okabe", "deuteranopia", "protanopia", "tritanopia")
    PREVIEW_BADGE = (By.CSS_SELECTOR, ".settings-preview__badge")
    PALETTE_CHIPS = (By.CSS_SELECTOR, '[data-testid="settings-preview-palette"] .settings-preview__color-chip')

    def is_open(self) -> bool:
        return self.is_visible(self.by_testid("settings-modal-overlay"))

    def toggle_theme(self):
        self.click_testid("settings-theme-switch")

    def is_dark_theme(self) -> bool:
        return self.get_html_attr("data-theme") == "dark"

    def set_mascot_mode(self, mode: str):
        """mode: 'mascot' | 'button'"""
        self.click_testid(f"settings-mascot-mode-{mode}")

    def toggle_colorblind(self):
        self.click_testid("settings-colorblind-switch")

    def is_colorblind_enabled(self) -> bool:
        return self.get_html_attr("data-colorblind") == "true"

    def select_colorblind_type(self, cb_type: str):
        self.click_testid(f"settings-colorblind-type-{cb_type}")

    def get_preview_badge_text(self) -> str:
        return self.wait_visible(self.PREVIEW_BADGE).text.strip()

    def get_palette_chips_colors(self) -> list[str]:
        chips = self.driver.find_elements(*self.PALETTE_CHIPS)
        return [c.value_of_css_property("background-color") for c in chips]

    def close_by_button(self):
        self.click_testid("settings-modal-close-btn")
        self.wait_invisible(self.by_testid("settings-modal-overlay"))

    def close_by_overlay(self):
        overlay = self.wait_visible(self.by_testid("settings-modal-overlay"))
        self.driver.execute_script("arguments[0].click();", overlay)
        self.wait_invisible(self.by_testid("settings-modal-overlay"))
