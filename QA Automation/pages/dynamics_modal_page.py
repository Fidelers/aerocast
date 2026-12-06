from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait

from pages.base_page import BasePage


class DynamicsModalPage(BasePage):
    """Page Object для модального окна динамики качества воздуха."""

    MAIN_CHART_TITLE = (By.CSS_SELECTOR, '[data-testid="dynamics-modal-main-chart"] h3')
    MAIN_CHART_SVG = (By.CSS_SELECTOR, '[data-testid="dynamics-modal-main-chart"] svg')
    CHART_POINT_RECTS = (
        By.CSS_SELECTOR,
        '[data-testid="dynamics-modal-main-chart"] svg rect[role="button"]',
    )
    ACTIVE_META_TIME = (By.CSS_SELECTOR, ".dynamics-modal-meta .meta-item--active")

    def is_open(self) -> bool:
        return self.is_visible(self.by_testid("dynamics-modal-overlay"))

    def get_modal_colorblind_attr(self) -> str | None:
        return self.wait_present(
            (By.CSS_SELECTOR, ".dynamics-modal-content")
        ).get_attribute("data-colorblind")

    def close_by_button(self):
        self.click_testid("dynamics-modal-close-btn")
        self.wait_invisible(self.by_testid("dynamics-modal-overlay"))

    def select_preset(self, preset: str):
        """preset: 'day' | '3days' | 'week' | 'all'"""
        self.click_testid(f"preset-{preset}-btn")

    def get_active_preset_class(self, preset: str) -> str:
        return self.wait_present(self.by_testid(f"preset-{preset}-btn")).get_attribute("class") or ""

    def toggle_all_days(self):
        checkbox = self.wait_present(self.by_testid("all-days-toggle"))
        self.driver.execute_script("arguments[0].click();", checkbox)

    def is_all_days_checked(self) -> bool:
        return self.wait_present(self.by_testid("all-days-toggle")).is_selected()

    def is_all_days_disabled(self) -> bool:
        return not self.wait_present(self.by_testid("all-days-toggle")).is_enabled()

    def set_step_hours(self, hours: int):
        select_el = self.wait_visible(self.by_testid("step-hours-select"))
        Select(select_el).select_by_value(str(hours))

    def get_main_chart_title(self) -> str:
        return self.wait_visible(self.MAIN_CHART_TITLE).text.strip()

    def select_pollutant_card(self, pollutant_key: str):
        self.click_testid(f"pollutant-card-{pollutant_key}")

    def reset_to_aqi(self):
        self.click_testid("reset-to-aqi-btn")

    def get_main_chart_points_count(self) -> int:
        return len(self.driver.find_elements(*self.CHART_POINT_RECTS))

    def click_chart_point(self, index: int) -> str:
        points = self.driver.find_elements(*self.CHART_POINT_RECTS)
        target = points[index]
        aria = target.get_attribute("aria-label") or ""
        self.driver.execute_script(
            "arguments[0].dispatchEvent(new MouseEvent('click', {bubbles: true}));",
            target,
        )
        return aria

    def get_active_meta_text(self) -> str:
        return self.wait_visible(self.ACTIVE_META_TIME).text.strip()

    def drag_select_range_on_main_chart(self):
        svg = self.wait_visible(self.MAIN_CHART_SVG)
        self.scroll_into_view(svg)
        size = svg.size
        start_x = -int(size["width"] * 0.25)
        end_x = int(size["width"] * 0.25)
        (
            ActionChains(self.driver)
            .move_to_element_with_offset(svg, start_x, 0)
            .click_and_hold()
            .move_to_element_with_offset(svg, end_x, 0)
            .release()
            .perform()
        )

    def reset_custom_range(self):
        self.click_testid("reset-range-btn")
        self.wait_invisible(self.by_testid("reset-range-btn"))

    def open_export_modal(self):
        self.click_testid("dynamics-export-btn")
        return self.wait_visible(self.by_testid("export-modal-overlay"))
