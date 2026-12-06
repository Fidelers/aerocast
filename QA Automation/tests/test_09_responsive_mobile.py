import pytest

from pages.right_panel_page import RightPanelPage
from pages.sidebar_page import SidebarPage


@pytest.mark.responsive
class TestResponsiveMobile:
    def test_mobile_sidebar_drawer_and_right_panel(self, app_ready):
        app_ready.set_window_size(390, 844)
        sidebar = SidebarPage(app_ready)
        right_panel = RightPanelPage(app_ready)

        assert sidebar.is_visible(sidebar.by_testid("mobile-menu-toggle"))

        sidebar.open_mobile_sidebar()
        assert "sidebar--open" in (
            sidebar.wait_present(sidebar.by_testid("sidebar")).get_attribute("class") or ""
        )

        sidebar.close_mobile_sidebar()
        assert "sidebar--open" not in (
            sidebar.wait_present(sidebar.by_testid("sidebar")).get_attribute("class") or ""
        )

        if right_panel.is_panel_open():
            right_panel.close_panel()
            assert not right_panel.is_panel_open()
            right_panel.reopen_panel_via_fab()
            assert right_panel.is_panel_open()

    def test_mobile_sidebar_closes_by_backdrop_click(self, app_ready):
        app_ready.set_window_size(390, 844)
        sidebar = SidebarPage(app_ready)

        sidebar.open_mobile_sidebar()
        assert "sidebar--open" in (
            sidebar.wait_present(sidebar.by_testid("sidebar")).get_attribute("class") or ""
        )

        sidebar.close_mobile_sidebar_via_backdrop()
        assert "sidebar--open" not in (
            sidebar.wait_present(sidebar.by_testid("sidebar")).get_attribute("class") or ""
        )
