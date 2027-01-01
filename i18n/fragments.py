"""Finds the Hebrew text fragments of the app's source, one by one, in place."""
import re

HEB = "\u0590-\u05FF"
# a fragment starts at a Hebrew letter and runs over plain text; a quote or an apostrophe counts only between Hebrew
# letters (סה"כ, צ'אט) or when it is escaped
FRAG = re.compile(rf"[{HEB}](?:[^<>{{}}$`|\n\"'\\=\[\]]|(?<=[{HEB}])[\"'](?=[{HEB}])|(?<=[{HEB}])\\['\"](?=[{HEB}]))*")
TAIL = " ,(:;/&?-+·"


def spans(line):
    for m in FRAG.finditer(line):
        t = m.group().rstrip()
        yield m.start(), m.start() + len(t), t
