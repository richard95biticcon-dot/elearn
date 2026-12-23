"""Parse downloaded jollibee.com.ph menu pages into JSONL rows.

Item names and descriptions come from the category pages; prices come from the item
pages, where one was served (the site refused most item-page requests)."""
import sys, re, json, html, pathlib

cat_dir, item_dir, out_path = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]

def clean(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).replace('\u3164', '').strip()

rows, seen = [], set()
for f in sorted(cat_dir.glob('*.html')):
    h = f.read_text(encoding='utf-8', errors='replace')
    cat = f.stem.replace('-n-', ' & ').replace('-and-', ' & ').replace('-', ' ').title()
    for card in h.split('<div class="card-div">')[1:]:
        t = re.search(r'menu-item-title[^>]*>(.*?)</h3>', card, re.S)
        d = re.search(r'description-wrapper[^>]*>(.*?)</div>', card, re.S)
        a = re.search(r'href="(/menu/([a-z0-9-]+)/([a-z0-9-]+))"', card)
        if not t or not a:
            continue
        name, path = clean(t.group(1)), a.group(1)
        if path in seen:
            continue
        seen.add(path)
        price, price_text = None, ''
        ip = item_dir / f'{a.group(2)}__{a.group(3)}.html'
        if ip.exists():
            ih = ip.read_text(encoding='utf-8', errors='replace')
            if 'Just a moment' not in ih:
                pm = re.search(r'(Starts at\s*)?₱\s*([\d,]+(?:\.\d+)?)', clean(re.sub(r'<script.*?</script>|<style.*?</style>', ' ', ih, flags=re.S)))
                if pm:
                    price, price_text = float(pm.group(2).replace(',', '')), pm.group(0)
        rows.append({
            'restaurant': 'Jollibee', 'category': cat, 'item': name, 'price_php': price, 'price_text': price_text,
            'notes': clean(d.group(1)) if d else '', 'price_as_of': '2026-12' if price is not None else '',
            'source': 'jollibee.com.ph (official)', 'source_url': 'https://www.jollibee.com.ph' + path,
        })
with open(out_path, 'w', encoding='utf-8') as o:
    for r in rows:
        o.write(json.dumps(r, ensure_ascii=False) + '\n')
print(len(rows), 'rows;', sum(r['price_php'] is not None for r in rows), 'with price')
