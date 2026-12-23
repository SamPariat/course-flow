"""The player's speed: one button that opens the list."""
import re


class Speeds:
    def __init__(self, scope):
        self.scope = scope

    def list(self):
        b = self.scope.get_by_role("button", name=re.compile(r"^[\d.]+x speed$"))
        if b.get_attribute("aria-expanded") == "false":
            b.click()
        return self.scope.get_by_role("group", name="Speed").get_by_role("button")

    def nth(self, i):
        return self.list().nth(i)

    def named(self, name):
        self.list()
        return self.scope.get_by_role("group", name="Speed").get_by_role("button", name=name, exact=True)

    def all_inner_texts(self):
        return self.list().all_inner_texts()

    def now(self):
        return self.scope.get_by_role("button", name=re.compile(r"^[\d.]+x speed$")).inner_text().split()[0]
