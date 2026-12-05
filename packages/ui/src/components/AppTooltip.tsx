import { Tooltip, type TooltipProps } from 'antd';

/**
 * Desktop tooltips are arrow-less and 12px. The colors come from the shared
 * provider tokens (`--brand-tooltip`), so this wrapper only owns the geometry.
 */
export function AppTooltip(props: TooltipProps) {
  return <Tooltip arrow={false} {...props} />;
}

export default AppTooltip;
