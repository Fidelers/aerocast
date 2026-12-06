from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from pages.base_page import BasePage


class SidebarPage(BasePage):
    """Page Object для левой боковой панели (поиск города, режимы, время, геолокация, вход в чат)."""

    DAY_CARDS = (By.CSS_SELECTOR, '[data-testid^="day-card-"]')
    FORECAST_CARDS = (By.CSS_SELECTOR, '.day-card--forecast')
    TODAY_CARD = (By.CSS_SELECTOR, '[data-is-today="true"]')
    TIME_BUTTONS = (By.CSS_SELECTOR, '[data-testid^="time-btn-"]')
    CITY_ITEMS = (By.CSS_SELECTOR, '[data-testid="city-search-item"]')
    FORECAST_BADGE = (By.CSS_SELECTOR, '[data-testid="forecast-badge"]')

    def open_settings(self):
        self.click_testid("sidebar-settings-btn")
        return self.wait_visible(self.by_testid("settings-modal-overlay"))

    def open_about(self):
        self.click_testid("sidebar-info-btn")
        return self.wait_visible(self.by_testid("modal-overlay"))

    def search_city(self, query: str):
        inp = self.type_text(self.by_testid("city-search-input"), query)
        self.wait_visible(self.by_testid("city-search-dropdown"), timeout=20)
        return inp

    def select_first_city_result(self) -> str:
        items = WebDriverWait(self.driver, 20).until(
            lambda d: d.find_elements(*self.CITY_ITEMS)
        )
        first = items[0]
        label = first.text.strip()
        self.safe_click(first)
        self.wait_invisible(self.by_testid("city-search-dropdown"))
        return label

    def is_city_empty_state_visible(self) -> bool:
        return self.is_visible(self.by_testid("city-search-empty"))

    def close_city_dropdown_with_escape(self):
        inp = self.wait_visible(self.by_testid("city-search-input"))
        inp.send_keys(Keys.ESCAPE)
        self.wait_invisible(self.by_testid("city-search-dropdown"))

    def set_view_mode(self, mode: str):
        """mode: 'numeric' | 'color' | 'combo'"""
        self.click_testid(f"view-mode-{mode}")

    def get_active_view_mode(self) -> str | None:
        for mode in ("numeric", "color", "combo"):
            el = self.wait_present(self.by_testid(f"view-mode-{mode}"))
            if "segmented__btn--active" in (el.get_attribute("class") or ""):
                return mode
        return None

    def get_day_cards(self):
        return self.driver.find_elements(*self.DAY_CARDS)

    def select_first_forecast_day(self):
        cards = self.driver.find_elements(*self.FORECAST_CARDS)
        assert cards, "Карточки прогнозных дней не найдены"
        self.safe_click(cards[0])
        return cards[0].get_attribute("title")

    def select_today_day(self):
        card = self.wait_present(self.TODAY_CARD)
        self.safe_click(card)
        return card.get_attribute("title")

    def is_forecast_badge_visible(self) -> bool:
        return self.is_visible(self.FORECAST_BADGE)

    def get_time_buttons(self):
        return self.driver.find_elements(*self.TIME_BUTTONS)

    def select_time_by_index(self, idx: int) -> str:
        buttons = self.get_time_buttons()
        target = buttons[idx]
        label = target.text.strip()
        self.safe_click(target)
        return label

    def get_active_time_label(self) -> str:
        el = self.wait_present((By.CSS_SELECTOR, ".times .time--active"))
        return el.text.strip()

    def click_select_current_time(self):
        self.click_testid("select-current-time-btn")

    def click_locate_me(self):
        self.click_testid("geo-locate-btn")

    def open_ai_chat_via_mascot(self):
        self.click_testid("aya-mascot-sidebar")
        return self.wait_visible(self.by_testid("ai-chat-window"))

    def open_ai_chat_via_button(self):
        self.click_testid("open-ai-chat-btn")
        return self.wait_visible(self.by_testid("ai-chat-window"))

    def open_mobile_sidebar(self):
        self.click_testid("mobile-menu-toggle")
        WebDriverWait(self.driver, 10).until(
            lambda d: "sidebar--open"
            in (d.find_element(*self.by_testid("sidebar")).get_attribute("class") or "")
        )

    def close_mobile_sidebar(self):
        self.click_testid("sidebar-close-btn")
        WebDriverWait(self.driver, 10).until(
            lambda d: "sidebar--open"
            not in (d.find_element(*self.by_testid("sidebar")).get_attribute("class") or "")
        )

    def close_mobile_sidebar_via_backdrop(self):
        backdrop = self.wait_present((By.CSS_SELECTOR, ".sidebar-backdrop--visible"))
        self.driver.execute_script("arguments[0].click();", backdrop)
        WebDriverWait(self.driver, 10).until(
            lambda d: "sidebar--open"
            not in (d.find_element(*self.by_testid("sidebar")).get_attribute("class") or "")
        )
