---
name: Lumina Glass
colors:
  surface: '#0d1515'
  surface-dim: '#0d1515'
  surface-bright: '#323b3b'
  surface-container-lowest: '#081010'
  surface-container-low: '#151d1d'
  surface-container: '#192121'
  surface-container-high: '#232b2c'
  surface-container-highest: '#2e3637'
  on-surface: '#dce4e4'
  on-surface-variant: '#b9caca'
  inverse-surface: '#dce4e4'
  inverse-on-surface: '#2a3232'
  outline: '#849495'
  outline-variant: '#3a494a'
  surface-tint: '#00dce5'
  primary: '#e9feff'
  on-primary: '#003739'
  primary-container: '#00f5ff'
  on-primary-container: '#006c71'
  inverse-primary: '#00696e'
  secondary: '#e8b3ff'
  on-secondary: '#500074'
  secondary-container: '#9d03de'
  on-secondary-container: '#f5d6ff'
  tertiary: '#fff9f0'
  on-tertiary: '#3a3000'
  tertiary-container: '#ffdb3f'
  on-tertiary-container: '#736000'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#63f7ff'
  primary-fixed-dim: '#00dce5'
  on-primary-fixed: '#002021'
  on-primary-fixed-variant: '#004f53'
  secondary-fixed: '#f6d9ff'
  secondary-fixed-dim: '#e8b3ff'
  on-secondary-fixed: '#310049'
  on-secondary-fixed-variant: '#7200a3'
  tertiary-fixed: '#ffe16c'
  tertiary-fixed-dim: '#e7c427'
  on-tertiary-fixed: '#221b00'
  on-tertiary-fixed-variant: '#544600'
  background: '#0d1515'
  on-background: '#dce4e4'
  surface-variant: '#2e3637'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 56px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.01em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  title-md:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 28px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-caps:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.05em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 4px
  container-padding: 24px
  gutter: 16px
  margin-mobile: 16px
  max-width: 1440px
---

## Brand & Style

This design system is built for high-end technical environments where precision meets fluid aesthetics. The brand personality is **Professional, High-Tech, and Fluid**, targeting owners and power users who require a sophisticated, focused workspace. 

The visual style is **Glassmorphism**, characterized by deep spatial layers, frosted-glass surfaces, and vibrant neon accents that pierce through a dark, monolithic atmosphere. The UI should evoke a sense of "digital glass"—refined, translucent, and physically grounded through light refraction and subtle glowing borders. It balances the raw power of developer-centric tools with the elegance of a premium consumer product.

## Colors

The palette is anchored by a deep **#171717 Base Background**, providing a high-contrast canvas for the neon spectrum.

- **Surface Colors:** Use semi-transparent variants of the base (e.g., `rgba(255, 255, 255, 0.03)`) to create the glass effect.
- **Neon Accents:** Used sparingly for critical feedback, status indicators, and subtle glow effects. Cyan and Purple serve as the primary brand drivers.
- **Glass Borders:** Borders should use a linear gradient (top-left to bottom-right) from a higher opacity white (0.15) to a lower opacity white (0.05) to simulate edge highlights.

## Typography

The system utilizes **Inter** for its neutral, systematic clarity. 

- **Hierarchy:** High contrast in weight is preferred over size to maintain a compact, professional feel.
- **Readability:** For glass surfaces, use a slight text shadow (`0 2px 4px rgba(0,0,0,0.5)`) to ensure legibility against complex background blurs.
- **Labels:** Use `label-caps` for table headers and sidebar categories to create a distinct structural separation from content.

## Layout & Spacing

This design system uses a **Fluid Grid** model with a 12-column structure for desktop and a 4-column structure for mobile.

- **Rhythm:** All spacing is derived from a 4px baseline. Components typically use 16px (4 units) or 24px (6 units) for internal padding.
- **Sidebar:** A fixed-width sidebar (280px) is standard for desktop navigation, utilizing the same glassmorphic properties as cards but with a higher blur value (30px+).
- **Safe Areas:** Ensure a minimum of 24px margin on all sides for tablet and desktop views to maintain the "floating" premium feel.

## Elevation & Depth

Depth is conveyed through a combination of **Backdrop Blurs** and **Radial Glows** rather than traditional drop shadows.

- **Backdrop Filter:** All glass surfaces must apply `backdrop-filter: blur(16px)`. 
- **Layering:** Level 1 surfaces (cards) use a subtle white inner-stroke. Level 2 surfaces (modals/popovers) use a more pronounced neon "under-glow" using a radial gradient positioned behind the element to suggest it is emitting light.
- **Z-Axis:** Use `z-index` tiers strictly: Sidebar (100), Floating Action Buttons (200), Modals (500).

## Shapes

The system uses a **Rounded** language (0.5rem base) to soften the technical edge.

- **Cards & Modals:** Use `rounded-xl` (1.5rem / 24px) to emphasize the "object" nature of the glass panels.
- **Inputs & Buttons:** Use `rounded-lg` (1rem / 16px) for a modern, ergonomic feel.
- **Indicators:** Small chips and status dots remain fully circular (pill-shaped).

## Components

### Cards
Cards are the primary container. They feature a `1px` gradient border (White at 15% to 5%) and a radial gradient background that originates from the top-left to provide a subtle "sheen."

### Buttons
Buttons use a solid neon fill for primary actions and a "ghost glass" style for secondary actions. Micro-interactions should include a slight scale-up (1.02) and an increase in glow intensity (box-shadow: 0 0 15px [accent_color]) on hover.

### Sidebar Navigation
The sidebar is a translucent vertical panel. Active states are indicated by a vertical neon line on the left edge and a subtle background tint of the primary accent color at 10% opacity.

### Data Tables
Tables should avoid heavy row lines. Instead, use a very subtle hover state background change. Headers are styled with `label-caps` and are sticky-positioned within the scroll container.

### Inputs
Search and form fields utilize a `rgba(255, 255, 255, 0.05)` fill with a neon bottom-border that illuminates fully on focus.