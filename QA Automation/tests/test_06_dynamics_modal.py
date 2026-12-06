import pytest

from pages.dynamics_modal_page import DynamicsModalPage
from pages.export_modal_page import ExportModalPage
from pages.right_panel_page import RightPanelPage
from pages.sidebar_page import SidebarPage


@pytest.mark.regression
class TestDynamicsModal:
    def test_presets_all_days_toggle_and_step_hours(self, app_ready):
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)

        right_panel.open_dynamics_modal()
        assert dynamics.is_open()
        assert "EAQI" in dynamics.get_main_chart_title()

        day_points = dynamics.get_main_chart_points_count()
        assert day_points > 0

        dynamics.select_preset("3days")
        assert "dynamics-preset-btn--active" in dynamics.get_active_preset_class("3days")
        assert dynamics.is_all_days_checked()
        assert dynamics.get_main_chart_points_count() >= day_points

        dynamics.select_preset("week")
        assert "dynamics-preset-btn--active" in dynamics.get_active_preset_class("week")

        dynamics.select_preset("all")
        all_points_1h = dynamics.get_main_chart_points_count()
        assert all_points_1h > day_points

        # При шаге 24 ч переключатель "Все дни" блокируется и появляется подсказка
        dynamics.set_step_hours(24)
        assert dynamics.is_all_days_disabled()
        assert dynamics.is_visible(dynamics.by_testid("all-days-hint"))
        assert dynamics.get_main_chart_points_count() < all_points_1h

        dynamics.set_step_hours(3)
        assert not dynamics.is_all_days_disabled()

        dynamics.toggle_all_days()
        assert not dynamics.is_all_days_checked()
        dynamics.close_by_button()
        assert not dynamics.is_open()

    def test_switch_all_pollutant_charts_and_reset_to_aqi(self, app_ready):
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)

        right_panel.open_dynamics_modal()
        for key in right_panel.POLLUTANT_KEYS:
            dynamics.select_pollutant_card(key)
            assert dynamics.is_visible(dynamics.by_testid("reset-to-aqi-btn"))
            assert "EAQI" not in dynamics.get_main_chart_title()

        dynamics.reset_to_aqi()
        assert "EAQI" in dynamics.get_main_chart_title()
        assert not dynamics.is_visible(dynamics.by_testid("reset-to-aqi-btn"))

    def test_click_point_and_escape_hierarchy_with_export_modal(self, app_ready):
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)
        export_modal = ExportModalPage(app_ready)

        right_panel.open_dynamics_modal()
        points_count = dynamics.get_main_chart_points_count()
        assert points_count >= 2
        dynamics.click_chart_point(0)
        assert "00:00" in dynamics.get_active_meta_text()

        # Проверка иерархии Escape: сначала закрывается окно экспорта, затем окно динамики
        dynamics.open_export_modal()
        assert export_modal.is_open()

        export_modal.press_escape()
        export_modal.wait_invisible(export_modal.by_testid("export-modal-overlay"))
        assert not export_modal.is_open()
        assert dynamics.is_open()

        dynamics.press_escape()
        dynamics.wait_invisible(dynamics.by_testid("dynamics-modal-overlay"))
        assert not dynamics.is_open()

    def test_drag_range_selection_reset_and_time_sync_with_sidebar(self, app_ready):
        sidebar = SidebarPage(app_ready)
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)

        right_panel.open_dynamics_modal()

        # Выделение диапазона мышью по главному графику
        dynamics.drag_select_range_on_main_chart()
        assert dynamics.is_visible(dynamics.by_testid("reset-range-btn"))
        dynamics.reset_custom_range()
        assert not dynamics.is_visible(dynamics.by_testid("reset-range-btn"))

        # Возвращаемся к суточному виду и кликаем по точке 06:00 (индекс 6 при шаге 1 ч)
        dynamics.select_preset("day")
        dynamics.click_chart_point(6)
        assert "06:00" in dynamics.get_active_meta_text()

        dynamics.close_by_button()
        assert sidebar.get_active_time_label() == "06:00"
