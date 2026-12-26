/**
 * The admin console's charts. Screens keep passing Carbon-shaped `data` and `options`; each chart
 * here draws the design-system chart of the same kind (see the adapter for what carries over).
 * Colours follow the design system's own light and dark tokens, so no mode is passed in.
 */
import "./chartColours";

export {
  AreaChart,
  ComboChart,
  DonutChart,
  GroupedBarChart,
  LineChart,
  ScatterChart,
  SimpleBarChart,
  StackedBarChart,
} from "@ally-ui-mono/ui-shared/lib/carbon-chart-adapter/CarbonCharts";
