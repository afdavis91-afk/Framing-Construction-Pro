# Material Name Utilities

This module provides utility functions for converting raw material specification strings into human-readable formats.

## Overview

Construction material specifications often come in raw formats like `STUDS_2X4_16OC` or `PLYWOOD_3/4_4X8`. These utilities convert them to user-friendly formats like `Studs 2x4 16" OC` and `Plywood 3/4" 4'x8'`.

## Functions

### `humanizeMaterialName(rawSpec: string): string`

Converts a raw material specification string into a human-readable format.

**Examples:**
- `STUDS_2X4_16OC` → `Studs 2x4 16" OC`
- `PLYWOOD_3/4_4X8` → `Plywood 3/4" 4'x8'`
- `NAILS_16D_COMMON` → `Nails 16d Common`
- `OSB_7/16_4X8` → `OSB 7/16" 4'x8'`

**Features:**
- Converts underscores and hyphens to spaces
- Handles common material types (studs, plates, headers, joists, etc.)
- Processes dimensions (2x4, 3/4", etc.)
- Handles spacing patterns (16" OC, 24" OC)
- Preserves abbreviations (SPF, DF, LVL, OSB, PT)
- Capitalizes appropriately

### `getShortMaterialName(rawSpec: string): string`

Returns a shorter, more readable version of the material name for display in limited space.

**Examples:**
- `STUDS_2X4_16OC` → `Studs 2x4`
- `PLYWOOD_3/4_4X8` → `Plywood 3/4"`
- `JOISTS_2X8_16OC_8FT_SPAN` → `Joists 2x8`

### `getMaterialCategory(rawSpec: string): string`

Categorizes materials for grouping and organization purposes.

**Categories:**
- `Framing` - studs, plates, headers, joists, rafters, beams
- `Sheathing` - plywood, OSB, sheathing, drywall, gypsum
- `Fasteners` - nails, screws, fasteners, bolts
- `Connectors` - hangers, straps, ties, brackets, clips
- `Blocking` - blocking, firestopping, backing
- `Other` - anything not matching the above categories

## Usage

```typescript
import { humanizeMaterialName, getShortMaterialName, getMaterialCategory } from '../utils/materialNameUtils';

// Basic usage
const humanized = humanizeMaterialName('STUDS_2X4_16OC');
// Returns: "Studs 2x4 16" OC"

// Short name for limited space
const short = getShortMaterialName('STUDS_2X4_16OC');
// Returns: "Studs 2x4"

// Category for grouping
const category = getMaterialCategory('STUDS_2X4_16OC');
// Returns: "Framing"
```

## Integration Points

The material name utilities are now integrated throughout the application:

### Components
- **LineItemCard**: Displays humanized material names in the main view and expanded details
- **TakeoffResultsScreen**: Uses humanized names in search functionality

### Services
- **ExportService**: All export formats (CSV, summary, material list, pricing comparison, HTML) now use humanized names
- **PricingStore**: Console logs show both raw and humanized material names

### Pricing
- **Label utilities**: Pricing comparison titles use humanized material names

## Benefits

1. **Improved User Experience**: Material names are now readable and professional
2. **Better Search**: Users can search using natural language terms
3. **Professional Exports**: Reports and exports look more polished
4. **Consistent Formatting**: All material names follow the same formatting rules
5. **Accessibility**: Easier for users to understand material specifications

## Testing

Run the demo script to see examples:
```bash
npx ts-node src/utils/materialNameDemo.ts
```

Run the test suite:
```bash
npm test -- src/utils/materialNameUtils.test.ts
```

## Future Enhancements

- Add support for more material types and patterns
- Implement localization for different regions
- Add custom formatting rules for specific project types
- Integrate with material databases for enhanced recognition

