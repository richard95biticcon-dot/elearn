"""Parse downloaded mcdonalds.com.ph "our food" category pages (names + descriptions; the site shows no prices)."""
import sys, re, json, html, pathlib

src_dir, out_path = pathlib.Path(sys.argv[1]), sys.argv[2]

def clean(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()

rows, seen = [], set()
for f in sorted(src_dir.glob('*.html')):
    h = f.read_text(encoding='utf-8', errors='replace')
    text = clean(re.sub(r'<script.*?</script>|<style.*?</style>', ' ', h, flags=re.S))
    cat = f.stem.replace('-', ' ').title().replace('Mccafe', 'McCafé')
    names = [clean(n) for n in re.findall(r'<div class="fs50 lh100 mt30 mb20 break-word">(.*?)</div>', h, re.S)]
    for name in dict.fromkeys(n for n in names if n):
        m = re.search(re.escape(name) + r' Product Description (.*?) Order Now', text)
        key = (cat, name)
        if key in seen:
            continue
        seen.add(key)
        rows.append({
            'restaurant': "McDonald's", 'category': cat, 'item': name, 'price_php': None, 'price_text': '',
            'notes': m.group(1).strip() if m else '', 'price_as_of': '',
            'source': 'mcdonalds.com.ph (official, no prices shown)',
            'source_url': 'https://www.mcdonalds.com.ph/our-food/' + f.stem,
        })
with open(out_path, 'w', encoding='utf-8') as o:
    for r in rows:
        o.write(json.dumps(r, ensure_ascii=False) + '\n')
print(len(rows), 'rows')
