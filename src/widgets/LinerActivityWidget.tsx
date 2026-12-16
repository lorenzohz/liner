'use no memo';
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { getWidgetPalette, type LinerWidgetSnapshot } from '@/widgets/widgetStorage';

interface LinerActivityWidgetProps {
  snapshot: LinerWidgetSnapshot;
  width: number;
  height: number;
}

/**
 * Color-customizable Android Home Screen Widget showing latest LINER activity
 * (likes, comments, follows, and follow requests).
 */
export function LinerActivityWidget({ snapshot, height }: LinerActivityWidgetProps) {
  const palette = getWidgetPalette(snapshot.theme);
  const maxRows = height >= 200 ? 4 : 2;
  const rows = snapshot.activityItems.slice(0, maxRows);

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'liner:///activity' }}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: palette.bg,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.border,
        padding: 14,
        flexDirection: 'column',
      }}
    >
      <FlexWidget
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: 'match_parent',
          marginBottom: 8,
        }}
      >
        <TextWidget
          text="LINER · ACTIVITY"
          style={{
            fontSize: 10,
            fontWeight: 'bold',
            letterSpacing: 1.5,
            color: palette.accent as `#${string}`,
          }}
        />
        <FlexWidget
          style={{
            backgroundColor:
              snapshot.unreadCount > 0 ? (palette.accent as `#${string}`) : palette.card,
            borderRadius: 999,
            paddingHorizontal: 8,
            paddingVertical: 2,
          }}
        >
          <TextWidget
            text={snapshot.unreadCount > 0 ? `${snapshot.unreadCount} NEW` : 'CAUGHT UP'}
            style={{
              fontSize: 9,
              fontWeight: 'bold',
              color: snapshot.unreadCount > 0 ? palette.accentText : palette.muted,
            }}
          />
        </FlexWidget>
      </FlexWidget>

      {rows.length === 0 ? (
        <FlexWidget
          style={{
            flex: 1,
            width: 'match_parent',
            backgroundColor: palette.card,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 10,
          }}
        >
          <TextWidget
            text="All quiet on the deck — likes, comments, and followers appear here."
            style={{ fontSize: 11.5, color: palette.muted, textAlign: 'center' }}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', flex: 1 }}>
          {rows.map((act, idx) => (
            <FlexWidget
              key={act.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: 'match_parent',
                backgroundColor: palette.card,
                borderRadius: 11,
                borderWidth: 1,
                borderColor: act.unread ? (palette.accent as `#${string}`) : palette.border,
                paddingVertical: 7,
                paddingHorizontal: 10,
                marginTop: idx === 0 ? 0 : 6,
              }}
            >
              <FlexWidget style={{ flex: 1, marginRight: 8 }}>
                <TextWidget
                  text={`@${act.actorHandle} ${act.summary}`}
                  maxLines={1}
                  truncate="END"
                  style={{
                    fontSize: 11.5,
                    fontWeight: act.unread ? 'bold' : 'normal',
                    color: palette.text,
                  }}
                />
              </FlexWidget>
              <TextWidget
                text={act.timeLabel}
                style={{ fontSize: 9.5, color: palette.muted }}
              />
            </FlexWidget>
          ))}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
