'use no memo';
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { getWidgetPalette, type LinerWidgetSnapshot } from '@/widgets/widgetStorage';

interface LinerRecentWidgetProps {
  snapshot: LinerWidgetSnapshot;
  width: number;
  height: number;
}

/**
 * Color-customizable Android Home Screen Widget:
 * - Small (width < 220dp): Shows the last listened album or track and taps straight to review it.
 * - Medium / Large (width >= 220dp): Shows a selection of recently listened releases to pick & review.
 */
export function LinerRecentWidget({ snapshot, width, height }: LinerRecentWidgetProps) {
  const palette = getWidgetPalette(snapshot.theme);
  const isSmall = width < 220;
  const maxRows = height >= 200 ? 4 : 3;
  const items = snapshot.recentItems;
  const lead = items[0];

  if (isSmall) {
    const targetUri = lead
      ? `liner:///(tabs)/log?itemId=${encodeURIComponent(lead.id)}`
      : 'liner:///(tabs)/log';

    return (
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: targetUri }}
        style={{
          height: 'match_parent',
          width: 'match_parent',
          backgroundColor: palette.bg,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: palette.border,
          padding: 12,
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        <FlexWidget
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: 'match_parent',
          }}
        >
          <TextWidget
            text="LINER"
            style={{
              fontSize: 10,
              fontWeight: 'bold',
              letterSpacing: 2,
              color: palette.accent as `#${string}`,
            }}
          />
          {lead ? (
            <TextWidget
              text={lead.format}
              style={{
                fontSize: 9,
                fontWeight: 'bold',
                color: palette.muted,
              }}
            />
          ) : null}
        </FlexWidget>

        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
          <TextWidget
            text={lead ? lead.title : 'Ready to Spin'}
            maxLines={2}
            truncate="END"
            style={{
              fontSize: 14,
              fontWeight: 'bold',
              color: palette.text,
            }}
          />
          <TextWidget
            text={lead ? lead.artist : 'Open LINER to log a note'}
            maxLines={1}
            truncate="END"
            style={{
              fontSize: 11,
              color: palette.muted,
              marginTop: 2,
            }}
          />
        </FlexWidget>

        <FlexWidget
          style={{
            backgroundColor: palette.accent as `#${string}`,
            borderRadius: 10,
            paddingVertical: 5,
            paddingHorizontal: 8,
            alignItems: 'center',
            justifyContent: 'center',
            width: 'match_parent',
          }}
        >
          <TextWidget
            text="REVIEW →"
            style={{
              fontSize: 10,
              fontWeight: 'bold',
              color: palette.accentText,
              letterSpacing: 1,
            }}
          />
        </FlexWidget>
      </FlexWidget>
    );
  }

  return (
    <FlexWidget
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
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'liner:///(tabs)' }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: 'match_parent',
          marginBottom: 8,
        }}
      >
        <TextWidget
          text="LINER · RECENT SPINS"
          style={{
            fontSize: 10,
            fontWeight: 'bold',
            letterSpacing: 1.5,
            color: palette.accent as `#${string}`,
          }}
        />
        <TextWidget
          text="TAP TO REVIEW"
          style={{
            fontSize: 9,
            fontWeight: 'bold',
            color: palette.muted,
          }}
        />
      </FlexWidget>

      {items.length === 0 ? (
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'liner:///(tabs)/log' }}
          style={{
            flex: 1,
            width: 'match_parent',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: palette.card,
            borderRadius: 12,
            padding: 10,
          }}
        >
          <TextWidget
            text="Connect Spotify or queue releases to review from here."
            style={{ fontSize: 12, color: palette.muted, textAlign: 'center' }}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', flex: 1 }}>
          {items.slice(0, maxRows).map((item, idx) => (
            <FlexWidget
              key={item.id}
              clickAction="OPEN_URI"
              clickActionData={{
                uri: `liner:///(tabs)/log?itemId=${encodeURIComponent(item.id)}`,
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: 'match_parent',
                backgroundColor: palette.card,
                borderRadius: 11,
                borderWidth: 1,
                borderColor: palette.border,
                paddingVertical: 7,
                paddingHorizontal: 10,
                marginTop: idx === 0 ? 0 : 6,
              }}
            >
              <FlexWidget style={{ flexDirection: 'column', flex: 1, marginRight: 8 }}>
                <TextWidget
                  text={item.title}
                  maxLines={1}
                  truncate="END"
                  style={{ fontSize: 12.5, fontWeight: 'bold', color: palette.text }}
                />
                <TextWidget
                  text={`${item.artist} · ${item.format}`}
                  maxLines={1}
                  truncate="END"
                  style={{ fontSize: 10.5, color: palette.muted }}
                />
              </FlexWidget>
              <TextWidget
                text="RATE ★"
                style={{
                  fontSize: 10,
                  fontWeight: 'bold',
                  color: palette.accent as `#${string}`,
                }}
              />
            </FlexWidget>
          ))}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
