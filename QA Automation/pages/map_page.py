from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

from pages.base_page import BasePage


class MapPage(BasePage):
    """Page Object для карты MapLibre GL, переключения слоёв и уведомлений покрытия."""

    CANVAS = (By.CSS_SELECTOR, '[data-testid="map-container"] .maplibregl-canvas')
    ZOOM_IN = (By.CSS_SELECTOR, ".maplibregl-ctrl-zoom-in")
    ZOOM_OUT = (By.CSS_SELECTOR, ".maplibregl-ctrl-zoom-out")
    COMPASS = (By.CSS_SELECTOR, ".maplibregl-ctrl-compass")
    MARKER = (By.CSS_SELECTOR, ".maplibregl-marker, .map-marker")

    def wait_map_ready(self):
        self.wait_visible(self.CANVAS, timeout=20)
        WebDriverWait(self.driver, 20).until(
            lambda d: d.execute_script(
                "return Boolean(window.__aerocastMap && window.__aerocastMap.getCenter());"
            )
        )

    def get_map_center(self) -> dict:
        return self.driver.execute_script(
            "const c = window.__aerocastMap.getCenter(); return {lat: c.lat, lng: c.lng};"
        )

    def get_map_zoom(self) -> float:
        return float(self.driver.execute_script("return window.__aerocastMap.getZoom();"))

    def click_zoom_in(self):
        before = self.get_map_zoom()
        self.safe_click(self.ZOOM_IN)
        WebDriverWait(self.driver, 10).until(lambda d: self.get_map_zoom() > before)
        return self.get_map_zoom()

    def click_zoom_out(self):
        before = self.get_map_zoom()
        self.safe_click(self.ZOOM_OUT)
        WebDriverWait(self.driver, 10).until(lambda d: self.get_map_zoom() < before)
        return self.get_map_zoom()

    def open_layer_menu(self):
        self.click_testid("layer-switcher-toggle")
        WebDriverWait(self.driver, 10).until(
            lambda d: "layer-switcher__menu--visible"
            in (d.find_element(*self.by_testid("layer-switcher-menu")).get_attribute("class") or "")
        )

    def switch_layer(self, layer: str):
        """layer: 'osm' | 'satellite'"""
        self.open_layer_menu()
        self.click_testid(f"layer-option-{layer}")
        expected_label = "Спутник" if layer == "satellite" else "Карта"
        WebDriverWait(self.driver, 10).until(
            lambda d: expected_label
            in d.find_element(*self.by_testid("layer-switcher-toggle")).text
        )

    def get_active_layer_label(self) -> str:
        return self.wait_visible(self.by_testid("layer-switcher-toggle")).text.strip()

    def fire_map_click_at(self, lat: float, lon: float):
        """Программно отправляет клик по координатам карты (как пользовательский клик)."""
        self.driver.execute_script(
            """
            const m = window.__aerocastMap;
            const pt = m.project([arguments[1], arguments[0]]);
            m.fire('click', {
                lngLat: { lng: arguments[1], lat: arguments[0] },
                point: pt,
                originalEvent: { target: m.getCanvas() }
            });
            """,
            lat,
            lon,
        )

    def wait_coverage_warning(self) -> str:
        el = self.wait_visible(self.by_testid("coverage-notification"))
        return el.text.strip()

    def is_coverage_warning_visible(self) -> bool:
        return self.is_visible(self.by_testid("coverage-notification"))

    def close_coverage_warning(self):
        self.click_testid("coverage-notification-close")
        self.wait_invisible(self.by_testid("coverage-notification"))

    def click_marker(self):
        marker = self.wait_present(self.MARKER)
        self.driver.execute_script("arguments[0].click();", marker)
