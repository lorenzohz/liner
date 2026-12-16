'use no memo';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { LinerActivityWidget } from '@/widgets/LinerActivityWidget';
import { LinerRecentWidget } from '@/widgets/LinerRecentWidget';
import { loadWidgetSnapshot } from '@/widgets/widgetStorage';

export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  const { widgetInfo, widgetAction, renderWidget } = props;

  if (
    widgetAction === 'WIDGET_ADDED' ||
    widgetAction === 'WIDGET_UPDATE' ||
    widgetAction === 'WIDGET_RESIZED'
  ) {
    const snapshot = await loadWidgetSnapshot();
    if (widgetInfo.widgetName === 'LinerRecent') {
      renderWidget(
        LinerRecentWidget({
          snapshot,
          width: widgetInfo.width,
          height: widgetInfo.height,
        })
      );
      return;
    }
    if (widgetInfo.widgetName === 'LinerActivity') {
      renderWidget(
        LinerActivityWidget({
          snapshot,
          width: widgetInfo.width,
          height: widgetInfo.height,
        })
      );
    }
  }
}
