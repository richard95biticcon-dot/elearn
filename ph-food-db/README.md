# Philippine restaurant menu database

Menu items and peso prices for restaurant chains in the Philippines, collected on 2026-12-23.

| | |
|---|---|
| Menu items | 8,341 |
| Restaurants | 118 |
| Items with a price | 8,116 |

## Files

- `ph_food.sqlite` — table `menu_items`, view `restaurants`
- `menu_items.csv` — the same rows as CSV
- `restaurants.csv` — one line per restaurant: item count, price range, sources
- `raw/*.jsonl` — rows as parsed from each source, before merging
- `scripts/` — the parsers and `build_db.py`, which rebuilds the files above from `raw/`

## Columns

`restaurant`, `tier`, `category`, `item`, `price_php`, `price_text`, `notes`, `price_as_of`, `source`, `source_url`

`tier` is a rough label assigned by hand in `build_db.py` (`fast_food`, `cafe_bakery_dessert`, `casual_dining`, `upscale_casual`); it does not come from the sources.

## Sources and how far to trust them

| Source | Rows | Notes |
|---|---|---|
| menuprice.pages.dev | 8,038 | Third-party price listing for 116 chains. Its pages are titled "2023", so treat these prices as 2023 figures, not current ones. |
| jollibee.com.ph | 252 | Official current menu. 80 items carry the site's "Starts at" price; the site refused the other item pages, so those rows have a name and description but no price. |
| mcdonalds.com.ph | 51 | Official current item names and descriptions. The site shows no prices. |

## Not covered

- Fine dining, hotel restaurants and buffets: none collected.
- GrabFood and foodpanda (the sources with current branch-level prices): GrabFood's menu API needs a signed-in session and foodpanda refused automated requests.
- Independent restaurants and most chains outside the 118 listed in `restaurants.csv`.

## Example

```sql
SELECT restaurant, item, price_php FROM menu_items
WHERE item LIKE '%sisig%' AND price_php IS NOT NULL ORDER BY price_php;
```
