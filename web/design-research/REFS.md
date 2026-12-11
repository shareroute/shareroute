# References (measured 2026-12-11 with refshot.py, tokens beside each PNG)

## Hyperliquid trade (north star)
**Screen.** Perp trade screen: instrument stat strip, chart, order book, ticket, positions table.
**Steal.** Top nav 56px tall, 13px items, active item tinted not underlined; instrument strip with 12px grey label over 13px value, 6 stats in one row; ticket is a fixed 267px right column with a segmented Buy/Sell control 30px tall, 8px radius; panels separated by 4px gutters of ground colour rather than borders; ground rgb(13,23,28), body 16px, buttons 12px, radius 8px, padding 0 16px.
**Numbers, empty, action.** Every number tabular, right aligned. Empty positions table says one short sentence in 13px under the column headers. Primary action is a full width 33px button in the ticket.
**Do not take.** Teal accent (ours is amber for action and basis, ice for NAV). TradingView toolbar rail.
**PNG.** refs/hyperliquid-trade-1440.png

## Hyperliquid trade at 390
**Screen.** Same screen on a phone.
**Steal.** 56px header with hamburger, mark and Connect; instrument row 40px with symbol left and price 20px plus change right; section tabs 36px with 2px underline for the active one; content stacks to one column, tables scroll inside their own box.
**Numbers, empty, action.** Price stays pinned beside the symbol so the first screen answers what and how much.
**Do not take.** Hamburger for only four destinations (ours shows four tabs under the header). Cramped drawing toolbar.
**PNG.** refs/hyperliquid-trade-390.png

## Hyperliquid vaults (table)
**Screen.** Sortable list screen with one stat card and search.
**Steal.** h-title 34px, one stat card 356x82px with 14px label over 28px value; search field 400x32px with 8px radius; rows 30px, 12px text, 12px grey column headers, no row borders, sort caret on the active column; sparkline in the last column.
**Numbers, empty, action.** Money right of name, percentages coloured only by sign. Search is the primary control.
**Do not take.** 30px rows are below touch size; use 44px rows.
**PNG.** refs/hyperliquid-vaults-1440.png

## Uniswap explore (markets)
**Screen.** Token table with stat strip and filter pills.
**Steal.** Stat strip of 5 cells split by 1px vertical lines, 12px label over 18px value; table header is a filled 42px bar with 12px radius, rows 66px with logo, name 16px over ticker 14px grey; all numbers right aligned; background rgb(19,19,19), font Basel 16px weight 485.
**Numbers, empty, action.** Sort arrow on the active column; row is the link.
**Do not take.** Pink accent, trending cards row, 66px rows (too airy for 13 markets, use 52px).
**PNG.** refs/uniswap-explore-1440.png

## Uniswap token page (instrument detail)
**Screen.** Detail page: breadcrumb, identity block, big price, chart, sticky ticket on the right.
**Steal.** Breadcrumb 16px, identity with 56px logo and address chip; price 36px sits top left of the chart; range pills 32px under the chart; right column 360px holds the ticket with tabs Swap Limit Buy Sell, two stacked 135px amount boxes with 12px radius and a 54px action button.
**Numbers, empty, action.** Amount box shows value 32px with unit selector right; disabled button reads Enter an amount.
**Do not take.** The dotted empty chart; the earn upsell card.
**PNG.** refs/uniswap-token-1440.png

## Uniswap explore at 390
**Screen.** Markets table on a phone.
**Steal.** Table collapses to logo plus name plus price with change under it, 64px rows, no horizontal scroll; stat strip becomes a 2 column grid.
**Numbers, empty, action.** Keeps two numbers per row only.
**Do not take.** Bottom floating swap bar.
**PNG.** refs/uniswap-explore-390.png

## CoW Swap limit order
**Screen.** Limit order card centred under a 56px pill nav, Swap Limit TWAP tabs.
**Steal.** Card 470px wide, 16px radius, tabs 24px tall pills inside the card; nav items 16px with 12px 16px padding and 28px radius; network selector and Connect wallet right. Ground rgb(24,25,59), body Inter 16px.
**Numbers, empty, action.** Primary action is one full width 58px button inside the card.
**Do not take.** Mascot art, cookie card, purple ground.
**PNG.** refs/cowswap-limit-1440.png

## 1inch advanced limit
**Screen.** Limit order app with 72px headline over the form.
**Steal.** Nav 70px with 6 items at 16px; headline 72px weight 500 centred, then the form. Useful only as the counter example for an app route: the form is pushed below a marketing headline.
**Numbers, empty, action.** Connect wallet is a white pill top right.
**Do not take.** Marketing headline on an app route; app routes here start at the instrument.
**PNG.** refs/1inch-limitapp-1440.png

## Aerodrome swap
**Screen.** The venue ShareRoute routes through.
**Steal.** Nav 44px items 14px; two stacked token boxes 512px wide, 1px border, 12px radius; disabled primary 50px pill reading Connect wallet. Ground rgb(9,14,31), Inter 16px.
**Numbers, empty, action.** Empty amounts show 0 and $0.0 under them.
**Do not take.** Navy ground, migration modal, blue accent.
**PNG.** refs/aerodrome-swap-1440.png

## Linear landing (marketing)
**Screen.** Dark product landing where the real app fills the first screen.
**Steal.** h1 44px weight 590, tracking -0.44px, left aligned on an 86px margin; two 40px buttons; the product itself starts at 548px and is shown at true size with readable labels; nav 14px grey.
**Numbers, empty, action.** The product is the picture; no stat tiles above the fold.
**Do not take.** Inter; sign up first flow.
**PNG.** refs/linear-landing-1440.png

## Hyperliquid foundation landing (marketing)
**Screen.** Serif headline on a grotesk system.
**Steal.** h1 Teodor Light 80px weight 300 tracking -2.4px, two lines, left half; one sentence and one 48px button on the right half; nav chips 48px with 8px radius.
**Numbers, empty, action.** One action, repeated in nav.
**Do not take.** Light ground, logo marquee, particle art.
**PNG.** refs/hyperfoundation-1440.png

## xStocks landing (category competitor)
**Screen.** Tokenized stock landing with proof row.
**Steal.** h1 Geist 64px weight 700; proof row of four figures 32px with 16px grey label under each, first column is the sentence that introduces them; US restriction stated in a 13px bar on top.
**Numbers, empty, action.** Figures read as one sentence.
**Do not take.** Green gradient card and logo tiles.
**PNG.** refs/xstocks-landing-1440.png

## dYdX landing (nearest slop)
**Screen.** Dark DeFi landing built from stock blocks.
**Steal.** Only as a warning: 80px centred headline, four purple stat tiles, comparison table, phone mockups, card grid.
**Numbers, empty, action.** Numbers without a source call.
**Do not take.** All of it: centred hero, purple, tiles, mockups.
**PNG.** refs/dydx-landing-1440.png

