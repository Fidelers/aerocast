from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

from pages.base_page import BasePage


class AiChatPage(BasePage):
    """Page Object для встроенного AI-чата с маскотом Аей."""

    MESSAGES = (By.CSS_SELECTOR, '[data-testid="ai-chat-messages"] .ai-chat-msg')
    USER_MESSAGES = (By.CSS_SELECTOR, '[data-testid="ai-chat-messages"] .ai-chat-msg--user')
    ASSISTANT_MESSAGES = (
        By.CSS_SELECTOR,
        '[data-testid="ai-chat-messages"] .ai-chat-msg--assistant',
    )
    COMMAND_ITEMS = (By.CSS_SELECTOR, ".ai-chat-commands-popover__item")

    def is_open(self) -> bool:
        return self.is_visible(self.by_testid("ai-chat-window"))

    def get_messages_texts(self) -> list[str]:
        return [el.text.strip() for el in self.driver.find_elements(*self.MESSAGES)]

    def get_user_messages_count(self) -> int:
        return len(self.driver.find_elements(*self.USER_MESSAGES))

    def get_assistant_messages_count(self) -> int:
        return len(self.driver.find_elements(*self.ASSISTANT_MESSAGES))

    def open_commands_popover(self):
        self.click_testid("ai-chat-help-commands-btn")
        return self.wait_visible(self.by_testid("ai-chat-commands-popover"))

    def close_commands_popover(self):
        self.click_testid("ai-chat-commands-close-btn")
        self.wait_invisible(self.by_testid("ai-chat-commands-popover"))

    def is_commands_popover_open(self) -> bool:
        return self.is_visible(self.by_testid("ai-chat-commands-popover"))

    def click_command_by_substring(self, text_part: str):
        items = self.driver.find_elements(*self.COMMAND_ITEMS)
        for item in items:
            label = item.text.strip()
            if text_part in label:
                self.safe_click(item)
                return label
        raise AssertionError(f"Команда с текстом '{text_part}' не найдена в меню команд")

    def is_send_disabled(self) -> bool:
        return not self.wait_present(self.by_testid("ai-chat-send-btn")).is_enabled()

    def send_message(self, text: str):
        prev_user_count = self.get_user_messages_count()
        self.type_text(self.by_testid("ai-chat-input"), text)
        self.click_testid("ai-chat-send-btn")
        WebDriverWait(self.driver, 10).until(
            lambda d: self.get_user_messages_count() > prev_user_count
        )

    def wait_for_assistant_reply_count_at_least(self, min_count: int, timeout: int = 30):
        WebDriverWait(self.driver, timeout).until(
            lambda d: self.get_assistant_messages_count() >= min_count
        )

    def click_quick_analytics(self):
        prev_user_count = self.get_user_messages_count()
        self.click_testid("ai-chat-quick-analytics-btn")
        WebDriverWait(self.driver, 10).until(
            lambda d: self.get_user_messages_count() > prev_user_count
        )

    def click_settings(self):
        self.click_testid("ai-chat-settings-btn")
        return self.wait_visible(self.by_testid("settings-modal-overlay"))

    def click_new_dialog(self):
        self.click_testid("ai-chat-new-dialog-btn")
        WebDriverWait(self.driver, 10).until(
            lambda d: len(self.driver.find_elements(*self.MESSAGES)) == 1
        )

    def close_chat(self):
        self.click_testid("ai-chat-close-btn")
        self.wait_invisible(self.by_testid("ai-chat-window"))
