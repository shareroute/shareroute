# ShareRoute design system

Dark trading terminal. Amber is the basis and the action. Ice is the Chainlink NAV reference line.

## Color
| Token | Hex | Job |
|---|---|---|
| --bg | #0a0c11 | page ground |
| --panel | #10131a | panels |
| --raised | #171b24 | inputs, hover, selected row |
| --line | #232938 | borders in the app |
| --text | #ece9e1 | primary text |
| --muted | #99a1b3 | secondary text |
| --faint | #7b849a | labels |
| --amber | #f0b04a | actions, active state, basis |
| --amber-ink | #17120a | text on amber |
| --ice | #a9c6ea | Chainlink NAV |
| --up | #52c08f | fillable, confirmed |
| --down | #f2766b | errors |

## Type
- App: Schibsted Grotesk for UI, JetBrains Mono for figures. 12, 13, 14, 16, 20, 28, 40px.
- Landing: Gloock for display headings only, Schibsted Grotesk for text. Display clamp(40px, 5.6vw, 80px), tracking -0.02em, roman.
- Tabular figures on every number.

## Shape and space
Radius 6px panels, 4px controls. Spacing on a 4px grid: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.

## Components
- Top bar 52px. Segmented control 32px. Primary button 44px, full width in the ticket, press scale 0.97.
- Tables: 12px headers, 52px rows, numbers right aligned, whole row is the link.
- Every list has loading, empty and error states.
- Motion: opacity and transform only, off under prefers-reduced-motion.
