"""Parse downloaded menuprice.pages.dev restaurant pages into JSONL rows."""
import sys, re, json, html, pathlib

src_dir, out_path = pathlib.Path(sys.argv[1]), sys.argv[2]

def clean(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()

rows = []
for f in sorted(src_dir.glob('*.html')):
    h = f.read_text(encoding='utf-8', errors='replace')
    t = re.search(r'<title>(.*?)</title>', h, re.S)
    title = clean(t.group(1)) if t else f.stem
    m = re.match(r'(.*?)\s+Menu Prices?\b.*?(\d{4})?\s*-', title)
    name = m.group(1) if m else re.sub(r'\s+Menu.*', '', title)
    year = (re.search(r'(20\d\d)', title) or [None, None])[1]
    for tb in re.findall(r'<table class="menu-items">(.*?)</table>', h, re.S):
        th = re.search(r'<th[^>]*>(.*?)</th>', tb, re.S)
        cat = clean(th.group(1)) if th else ''
        for item, price in re.findall(r'<td class="menu">(.*?)</td>\s*<td class="price">(.*?)</td>', tb, re.S):
            item, price = clean(item), clean(price)
            num = re.search(r'[\d,]+(?:\.\d+)?', price)
            rows.append({
                'restaurant': name, 'category': cat, 'item': item,
                'price_php': float(num.group(0).replace(',', '')) if num else None,
                'price_text': price, 'notes': '',
                'price_as_of': year or '',
                'source': 'menuprice.pages.dev',
                'source_url': 'https://menuprice.pages.dev/ph/' + f.stem,
            })
with open(out_path, 'w', encoding='utf-8') as o:
    for r in rows:
        o.write(json.dumps(r, ensure_ascii=False) + '\n')
print(len(rows), 'rows;', len({r['restaurant'] for r in rows}), 'restaurants')
