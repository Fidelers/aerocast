import pytest
from selenium.webdriver.support.ui import WebDriverWait

from pages.ai_chat_page import AiChatPage
from pages.modals_page import SettingsModalPage
from pages.right_panel_page import RightPanelPage
from pages.sidebar_page import SidebarPage


@pytest.mark.ai_chat
class TestAiChatLight:
    """Лёгкие UI-проверки чата с Аей: основные кнопки, поповер команд, ввод и закрытие."""

    def test_open_chat_via_mascot_and_click_main_buttons(self, app_ready):
        sidebar = SidebarPage(app_ready)
        chat = AiChatPage(app_ready)
        settings = SettingsModalPage(app_ready)

        # Открытие чата через маскота в сайдбаре
        sidebar.open_ai_chat_via_mascot()
        assert chat.is_open()
        assert chat.is_visible(chat.by_testid("ai-chat-mascot-docked"))
        assert chat.is_send_disabled()

        # Проверка приветственного сообщения
        msgs = chat.get_messages_texts()
        assert len(msgs) == 1
        assert "Ая" in msgs[0]

        # Открытие и закрытие меню команд ("?")
        chat.open_commands_popover()
        assert chat.is_commands_popover_open()
        chat.close_commands_popover()
        assert not chat.is_commands_popover_open()

        # Кнопка настроек из шапки чата
        chat.click_settings()
        assert settings.is_open()
        settings.close_by_button()
        assert not settings.is_open()

        # Закрытие чата кнопкой "×"
        chat.close_chat()
        assert not chat.is_open()

    def test_commands_popover_and_message_send_and_reset(self, app_ready):
        sidebar = SidebarPage(app_ready)
        chat = AiChatPage(app_ready)

        sidebar.open_ai_chat_via_mascot()

        # Клик по команде смены темы из поповера (работает и без внешнего LLM за счёт fallback)
        chat.open_commands_popover()
        chat.click_command_by_substring("Включи тёмную тему")
        assert not chat.is_commands_popover_open()
        assert chat.get_user_messages_count() >= 1
        chat.wait_for_assistant_reply_count_at_least(2, timeout=30)
        WebDriverWait(app_ready, 10).until(
            lambda d: chat.get_html_attr("data-theme") == "dark"
        )

        # Отправка произвольного короткого сообщения через input + кнопку отправки
        chat.send_message("Привет!")
        assert chat.get_user_messages_count() >= 2

        # Быстрая кнопка аналитики по точке
        chat.click_quick_analytics()
        assert chat.get_user_messages_count() >= 3

        # Сброс диалога кнопкой "Начать новый диалог"
        chat.click_new_dialog()
        assert len(chat.get_messages_texts()) == 1
        assert chat.get_user_messages_count() == 0

    def test_open_chat_in_button_mode(self, app_ready):
        sidebar = SidebarPage(app_ready)
        settings = SettingsModalPage(app_ready)
        chat = AiChatPage(app_ready)

        sidebar.open_settings()
        settings.set_mascot_mode("button")
        settings.close_by_button()

        sidebar.open_ai_chat_via_button()
        assert chat.is_open()
        assert not chat.is_visible(chat.by_testid("ai-chat-mascot-docked"))
        chat.close_chat()

    def test_escape_hierarchy_closes_popover_before_chat(self, app_ready):
        sidebar = SidebarPage(app_ready)
        right_panel = RightPanelPage(app_ready)
        chat = AiChatPage(app_ready)

        right_panel.close_panel()
        sidebar.open_ai_chat_via_mascot()
        chat.open_commands_popover()
        assert chat.is_commands_popover_open()

        # Первый Escape закрывает только поповер команд
        chat.press_escape()
        chat.wait_invisible(chat.by_testid("ai-chat-commands-popover"))
        assert not chat.is_commands_popover_open()
        assert chat.is_open()

        # Второй Escape закрывает сам чат
        chat.press_escape()
        chat.wait_invisible(chat.by_testid("ai-chat-window"))
        assert not chat.is_open()
