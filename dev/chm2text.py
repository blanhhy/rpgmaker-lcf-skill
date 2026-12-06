#!/usr/bin/env python3
"""把 Help & Manual 导出的 CHM .htm 转成干净 markdown，便于低成本阅读。
用法: python chm2text.py <chm解压目录> <输出目录>
只取 <!--ZOOMRESTART--> 与 <!--ZOOMSTOP--> 之间的正文；表格转 markdown，图片保留文件名标记。
"""
import sys, os, re, html
from html.parser import HTMLParser

class Extractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.skip = 0
        self.in_table = 0
        self.row = []
        self.cell = []
        self.tables = []   # stack of table rows
        self.bold = 0
        self.pending_img = None

    def _flush_cell(self):
        txt = ''.join(self.cell).strip()
        txt = re.sub(r'\s+', ' ', txt)
        self.cell = []
        return txt

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('script', 'style'):
            self.skip += 1
        elif tag == 'img':
            src = a.get('src', '')
            alt = a.get('alt', '')
            self.cell.append(f'[图:{src}]')
            self.out.append(f'[图:{src}]')
        elif tag == 'br':
            if self.in_table: self.cell.append(' / ')
            else: self.out.append('\n')
        elif tag == 'p':
            if self.in_table: self.cell.append(' ')
            else: self.out.append('\n')
        elif tag == 'table':
            self.in_table += 1
            self.tables.append([])
            self.row = []
        elif tag == 'tr':
            self.row = []
        elif tag == 'td' or tag == 'th':
            self.cell = []
        elif tag in ('b', 'strong'):
            self.bold += 1
            if self.in_table: self.cell.append('**')
            else: self.out.append('**')
        elif tag == 'div':
            if not self.in_table: self.out.append('\n')

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.skip = max(0, self.skip - 1)
        elif tag in ('b', 'strong'):
            self.bold = max(0, self.bold - 1)
            if self.in_table: self.cell.append('**')
            else: self.out.append('**')
        elif tag in ('td', 'th'):
            self.row.append(self._flush_cell())
        elif tag == 'tr':
            if self.tables: self.tables[-1].append(self.row)
            self.row = []
        elif tag == 'table':
            self.in_table = max(0, self.in_table - 1)
            rows = self.tables.pop() if self.tables else []
            md = self._table_md(rows)
            if self.in_table and self.tables:
                # nested table: append into parent cell
                self.cell.append(md)
            else:
                self.out.append('\n' + md + '\n')
        elif tag == 'p':
            if self.in_table: self.cell.append(' ')
            else: self.out.append('\n')

    def handle_data(self, data):
        if self.skip: return
        if self.in_table:
            self.cell.append(data)
        else:
            self.out.append(data)

    def _table_md(self, rows):
        rows = [r for r in rows if any(c.strip() for c in r)]
        if not rows: return ''
        ncol = max(len(r) for r in rows)
        lines = []
        for i, r in enumerate(rows):
            r = r + [''] * (ncol - len(r))
            lines.append('| ' + ' | '.join(r) + ' |')
            if i == 0:
                lines.append('|' + '|'.join(['---'] * ncol) + '|')
        return '\n'.join(lines)

    def result(self):
        txt = ''.join(self.out)
        txt = html.unescape(txt)
        # bullet symbol ·  ->  -
        txt = txt.replace('\u00b7', '- ')
        # collapse blank lines
        txt = re.sub(r'[ \t]+\n', '\n', txt)
        txt = re.sub(r'\n{3,}', '\n\n', txt)
        # bold markers cleanup
        txt = txt.replace('****', '')
        return txt.strip() + '\n'

def convert(src_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    n = 0
    for fn in os.listdir(src_dir):
        if not fn.lower().endswith('.htm'): continue
        raw = open(os.path.join(src_dir, fn), encoding='latin-1').read()
        m = re.search(r'<!--ZOOMRESTART-->(.*?)<!--ZOOMSTOP-->', raw, re.S)
        body = m.group(1) if m else raw
        ex = Extractor()
        try:
            ex.feed(body)
            txt = ex.result()
        except Exception as e:
            txt = f'[提取失败: {e}]\n' + re.sub(r'<[^>]+>', ' ', body)
        title = re.search(r'<title>(.*?)</title>', raw, re.S)
        header = f'# {title.group(1).strip()}\n\n' if title else ''
        open(os.path.join(out_dir, fn[:-4] + '.md'), 'w', encoding='utf-8').write(header + txt)
        n += 1
    print(f'{src_dir} -> {out_dir}: {n} files')

if __name__ == '__main__':
    convert(sys.argv[1], sys.argv[2])