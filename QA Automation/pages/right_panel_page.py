import re
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

from pages.base_page import BasePage


class RightPanelPage(BasePage):
    """Page Object для правой панели качества воздуха."""

    POLLUTANT_KEYS = [
        "pm2_5",
        "pm10",
        "nitrogen_dioxide",
        "sulphur_dioxide",
        "ozone",
        "carbon_monoxide",
    ]

    META_ITEMS = (By.CSS_SELECTOR, ".right-air-panel .panel-meta__item")
    AQI_VALUE = (By.CSS_SELECTOR, ".aqi-indicator__number")
    AQI_LABEL = (By.CSS_SELECTOR, ".aqi-indicator__label")
    AQI_RECOMMENDATION = (By.CSS_SELECTOR, ".aqi-recommendation")
    ACTIVE_SCALE_ITEMS = (By.CSS_SELECTOR, ".scale-item--active")

    def is_panel_open(self) -> bool:
        return self.is_visible(self.by_testid("right-air-panel"))

    def wait_panel_open(self, timeout: int = 5) -> bool:
        self.wait_visible(self.by_testid("right-air-panel"), timeout=timeout)
        return True

    def close_panel(self):
        self.click_testid("right-panel-close-btn")
        self.wait_invisible(self.by_testid("right-air-panel"))
        self.wait_visible(self.by_testid("fab-open-panel"))

    def reopen_panel_via_fab(self):
        self.click_testid("fab-open-panel")
        self.wait_visible(self.by_testid("right-air-panel"))

    def get_meta_texts(self) -> list[str]:
        return [el.text.strip() for el in self.driver.find_elements(*self.META_ITEMS)]

    def get_coords(self) -> tuple[float, float] | None:
        meta = " ".join(self.get_meta_texts())
        m = re.search(r"Координаты:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)", meta)
        if not m:
            return None
        return float(m.group(1)), float(m.group(2))

    def get_aqi_text(self) -> tuple[str, str]:
        num = self.wait_visible(self.AQI_VALUE).text.strip()
        lbl = self.wait_visible(self.AQI_LABEL).text.strip()
        return num, lbl

    def get_recommendation_text(self) -> str:
        return self.wait_visible(self.AQI_RECOMMENDATION).text.strip()

    def get_active_scale_count(self) -> int:
        return len(self.driver.find_elements(*self.ACTIVE_SCALE_ITEMS))

    def click_pollutant_tile(self, key: str):
        self.click_testid(f"pollutant-tile-{key}")

    def hover_pollutant_tile(self, key: str):
        el = self.wait_visible(self.by_testid(f"pollutant-tile-{key}"))
        self.scroll_into_view(el)
        ActionChains(self.driver).move_to_element(el).perform()

    def is_pollutant_pinned(self, key: str) -> bool:
        el = self.wait_present(self.by_testid(f"pollutant-tile-{key}"))
        return el.get_attribute("data-pinned") == "true"

    def is_general_info_pinned_tag_visible(self) -> bool:
        try:
            self.wait_visible(self.by_testid("general-info-pinned-tag"), timeout=3)
            return True
        except Exception:
            return False

    def wait_general_info_pinned_tag_hidden(self):
        self.wait_invisible(self.by_testid("general-info-pinned-tag"), timeout=3)

    def get_general_info_title(self) -> str:
        return self.wait_visible(self.by_testid("general-info-title")).text.strip()

    def open_dynamics_modal(self):
        self.click_testid("aqi-indicator")
        return self.wait_visible(self.by_testid("dynamics-modal-overlay"))
