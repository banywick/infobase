import re
from ..base_processor import FastenerProcessor


class DefaultProcessor(FastenerProcessor):

    # Ловит (X12345) — буква + цифры в скобках, берём последнее
    _SKU_PATTERN = re.compile(r'\(([А-ЯA-Z]?\d+)\)')

    def can_process(self, text):
        fastener_keywords = [
            r'болт', r'гайк', r'шайб', r'кольц', r'винт',
            r'шпильк', r'шплинт', r'штифт', r'шпонк', r'заклепк'
        ]
        for keyword in fastener_keywords:
            if re.search(keyword, text, re.IGNORECASE):
                return False
        return True

    def process(self, text):
        matches = self._SKU_PATTERN.findall(text)
        if matches:
            return matches[-1]  # последнее значение из шаблона
        return text.strip()