# OrganizedFlagsAndIssues Component

A comprehensive React Native component that organizes construction flags and issues into logical categories with better visual hierarchy and user experience.

## Features

### 🎯 **Categorized Organization**
- **Critical Issues** (red, warning icon) - Requires immediate attention
- **Missing Information** (orange, help-circle icon) - Information not found or unclear
- **Quality Concerns** (yellow, eye icon) - Image or document quality issues
- **Processing Issues** (purple, settings icon) - Technical or processing errors
- **AI Assumptions** (green, bulb icon) - Intelligent decisions made by AI
- **Other** (gray, information-circle icon) - Additional information and notes

### 🚀 **Interactive Features**
- Expandable/collapsible category sections
- Expand All/Collapse All functionality
- Priority-based ordering (critical issues first)
- Statistics summary with counts per category
- Color-coded category headers with icons

### 📊 **Data Visualization**
- Confidence score bars with color coding
- Affected sheets display for each flag
- Category badges with counts
- Visual indicators for severity levels

### 🎨 **Design Features**
- Subtle background colors for each category
- Consistent spacing and typography
- Native feel with React Native components
- Tailwind CSS styling via NativeWind

## Usage

### Basic Implementation

```tsx
import { OrganizedFlagsAndIssues } from '../components/OrganizedFlagsAndIssues';

// In your component
<OrganizedFlagsAndIssues
  flags={flagsData}
  onReprocess={() => handleReprocess()}
/>
```

### Props

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `flags` | `Flag[]` | Yes | Array of flag objects to display |
| `onReprocess` | `() => void` | No | Callback function for reprocessing critical issues |

### Flag Object Structure

```tsx
interface Flag {
  type: string;           // Flag type (e.g., "MISSING_INFO", "ASSUMPTION")
  message: string;        // Human-readable description
  severity?: 'low' | 'medium' | 'high' | 'critical';  // Issue severity
  sheets?: string[];      // Affected sheet names
  confidence?: number;    // Confidence score (0-1)
  [key: string]: any;     // Additional properties
}
```

## Integration Example

### Replacing Existing Flags Section

```tsx
// Before: Simple list display
{flagsView.map((flag, index) => (
  <View key={index} className="mb-2 p-3 rounded-lg border border-gray-200 bg-white">
    <Text className="text-gray-900 font-medium">{flag.type.replace(/_/g, " ")}</Text>
    <Text className="text-gray-700 mt-1">{flag.message}</Text>
    {flag.sheets && <Text className="text-xs mt-1">Sheets: {flag.sheets.join(", ")}</Text>}
  </View>
))}

// After: Organized component
<OrganizedFlagsAndIssues
  flags={flagsView}
  onReprocess={() => navigation.navigate("ProjectDetails", { projectId })}
/>
```

## Categorization Logic

The component automatically categorizes flags based on:

1. **Critical Issues**: `severity === "critical"` or contains "critical" in type/message
2. **Missing Information**: Contains "missing", "not found", "unclear" in type/message
3. **Quality Concerns**: Contains "quality", "blurry", "illegible" in message
4. **Processing Issues**: Contains "process", "error", "failed" in message
5. **AI Assumptions**: `type === "ASSUMPTION"` or contains "assum" in message
6. **Other**: Everything else

## Styling

The component uses Tailwind CSS classes via NativeWind:

- **Category Colors**: Each category has its own color scheme
- **Responsive Design**: Adapts to different screen sizes
- **Accessibility**: Proper contrast ratios and touch targets
- **Consistent Spacing**: Uses Tailwind's spacing scale

## Performance

- **Memoized Categorization**: Flags are categorized only when the flags array changes
- **Efficient Rendering**: Only expanded categories render their content
- **Optimized State Management**: Minimal re-renders with proper state structure

## Accessibility

- **Screen Reader Support**: Proper accessibility labels and descriptions
- **Touch Targets**: Adequate size for mobile interaction
- **Color Contrast**: Meets accessibility standards
- **Keyboard Navigation**: Supports keyboard-based navigation

## Testing

The component includes comprehensive tests:

```bash
# Run tests
npm test OrganizedFlagsAndIssues

# Test coverage includes:
# - Rendering with various flag types
# - Empty state handling
# - Category expansion/collapse
# - Reprocess button functionality
# - Accessibility features
```

## Demo

See `OrganizedFlagsAndIssues.demo.tsx` for a complete demonstration of all features with sample data.

## Dependencies

- React Native
- @expo/vector-icons (for icons)
- NativeWind (for Tailwind CSS styling)

## Browser Support

- React Native (iOS/Android)
- Expo managed workflow
- NativeWind v4+

## Contributing

When modifying this component:

1. Maintain the existing API contract
2. Add tests for new features
3. Update the demo component
4. Follow the established design patterns
5. Ensure accessibility compliance
