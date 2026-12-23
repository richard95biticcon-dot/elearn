"""Write docs/menu.json (the data file the site in docs/ loads) from menu_items.csv."""
import sys, csv, json, pathlib

root = pathlib.Path(sys.argv[1])            # ph-food-db
out = pathlib.Path(sys.argv[2])             # docs/menu.json

def code(source):
    return 'jollibee' if source.startswith('jollibee') else 'mcdonalds' if source.startswith('mcdonalds') else 'menuprice'

recs = []
with open(root / 'menu_items.csv', newline='', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        price = float(r['price_php']) if r['price_php'] else None
        if price is not None and price == int(price):
            price = int(price)
        # restaurant, tier, category, item, price, notes, price_as_of, source
        recs.append([r['restaurant'], r['tier'], r['category'], r['item'], price, r['notes'], r['price_as_of'], code(r['source'])])
out.write_text('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in recs) + '\n]\n', encoding='utf-8')
print(len(recs), 'records ->', out, out.stat().st_size, 'bytes')
