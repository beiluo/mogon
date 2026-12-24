import { platform, Text, View } from "nsh";
import { currentWindow } from "nsh/desktop";
import { CN_FONT, COLORS, TITLE_BAR_HEIGHT, titleBarContentScale } from "./theme";

export interface AppTitleBarProps {
  /** True during Battle (ivory ink on deep sumi-ink arena); false on Home (sumi ink on Xuan paper). */
  isLightInk?: () => boolean;
  uiScale: () => number;
  subtitle?: () => string;
}

export function AppTitleBar(props: AppTitleBarProps) {
  const hasWindow = platform.os !== "web";
  const win = hasWindow ? currentWindow() : null;
  const tb = () => (win ? win.titleBar() : { height: TITLE_BAR_HEIGHT, left: 0, right: 0 });
  const barHeight = () => Math.max(tb().height || TITLE_BAR_HEIGHT, TITLE_BAR_HEIGHT);
  const ts = () => titleBarContentScale(props.uiScale ? props.uiScale() : 1);
  const isMaximized = () => (win ? win.state()?.mode === "maximized" : false);
  const lightInk = () => (props.isLightInk ? props.isLightInk() : false);

  const fg = () => (lightInk() ? COLORS.battleIvory : COLORS.inkDark);
  const fgSoft = () => (lightInk() ? "rgba(247, 241, 229, 0.62)" : COLORS.inkSecondary);
  const hairline = () => (lightInk() ? "rgba(247, 241, 229, 0.22)" : COLORS.inkLineStrong);
  const hoverBg = () => (lightInk() ? "rgba(247, 241, 229, 0.1)" : "rgba(31, 27, 24, 0.07)");
  const activeBg = () => (lightInk() ? "rgba(247, 241, 229, 0.18)" : "rgba(31, 27, 24, 0.13)");

  const scrim = () =>
    lightInk()
      ? "linear-gradient(180deg, rgba(12, 10, 10, 0.64) 0%, rgba(12, 10, 10, 0.18) 60%, rgba(12, 10, 10, 0) 100%)"
      : "linear-gradient(180deg, rgba(243, 236, 224, 0.85) 0%, rgba(243, 236, 224, 0) 100%)";

  const buttonStyle = () => ({
    width: 42 * Math.max(1, ts()),
    height: barHeight(),
    alignItems: "center" as const,
    justifyContent: "center" as const,
  });

  return (
    <View
      testID="app-title-bar"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        pointerEvents: "box-none",
      }}
    >
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 52,
          backgroundImage: scrim(),
          pointerEvents: "none",
        }}
      />

      <View
        desktop={hasWindow ? { windowDrag: true } : undefined}
        style={{
          height: barHeight(),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: tb().left + 14,
          paddingRight: tb().right,
        }}
      >
        {/* Vermilion Square Seal Emblem + 墨攻 Brand */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 * ts() }}>
          <View
            style={{
              width: 21 * ts(),
              height: 21 * ts(),
              borderRadius: 3 * ts(),
              backgroundColor: COLORS.sealRed,
              borderWidth: 1,
              borderColor: COLORS.sealRedTop,
              borderBottomWidth: 2,
              borderBottomColor: COLORS.sealRedBevel,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontSize: 12 * ts(),
                fontWeight: "900",
                color: "#FAF5EC",
                fontFamily: CN_FONT,
                lineHeight: 14 * ts(),
              }}
            >
              墨
            </Text>
          </View>
          <Text
            style={{
              fontSize: 13.5 * ts(),
              fontWeight: "900",
              letterSpacing: 3 * ts(),
              color: fg(),
              fontFamily: CN_FONT,
              lineHeight: 16 * ts(),
            }}
          >
            墨攻
          </Text>
          <View
            style={{
              width: 1,
              height: 11 * ts(),
              backgroundColor: hairline(),
              marginHorizontal: 2 * ts(),
            }}
          />
          <Text
            style={{
              fontSize: 11 * ts(),
              fontWeight: "700",
              letterSpacing: 1 * ts(),
              color: fgSoft(),
              fontFamily: CN_FONT,
              lineHeight: 14 * ts(),
            }}
          >
            {props.subtitle ? props.subtitle() : "小学英语水墨默写卷"}
          </Text>
        </View>

        {/* Windows / Linux custom window controls */}
        <If when={platform.os !== "macos" && platform.os !== "web"}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View
              testID="win-btn-minimize"
              desktop={{ windowControl: "minimize" }}
              style={buttonStyle()}
              hoverStyle={{ backgroundColor: hoverBg() }}
              activeStyle={{ backgroundColor: activeBg() }}
            >
              <View style={{ width: 11 * ts(), height: 1.3 * ts(), backgroundColor: fg() }} />
            </View>

            <View
              testID="win-btn-maximize"
              desktop={{ windowControl: "maximize" }}
              style={buttonStyle()}
              hoverStyle={{ backgroundColor: hoverBg() }}
              activeStyle={{ backgroundColor: activeBg() }}
            >
              <If when={!isMaximized()}>
                <View
                  style={{
                    width: 10 * ts(),
                    height: 10 * ts(),
                    borderRadius: 1.5 * ts(),
                    borderWidth: 1.2,
                    borderColor: fg(),
                  }}
                />
              </If>
              <If when={isMaximized()}>
                <View style={{ width: 11 * ts(), height: 11 * ts(), alignItems: "center", justifyContent: "center" }}>
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      width: 8 * ts(),
                      height: 8 * ts(),
                      borderRadius: 1.2 * ts(),
                      borderWidth: 1.1,
                      borderColor: fg(),
                    }}
                  />
                  <View
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: 0,
                      width: 8 * ts(),
                      height: 8 * ts(),
                      borderRadius: 1.2 * ts(),
                      borderWidth: 1.1,
                      borderColor: fg(),
                      backgroundColor: lightInk() ? COLORS.battleBg : COLORS.paperBase,
                    }}
                  />
                </View>
              </If>
            </View>

            <View
              testID="win-btn-close"
              desktop={{ windowControl: "close" }}
              style={buttonStyle()}
              hoverStyle={{ backgroundColor: "rgba(200, 40, 34, 0.22)" }}
              activeStyle={{ backgroundColor: "rgba(200, 40, 34, 0.38)" }}
            >
              <View style={{ width: 12 * ts(), height: 12 * ts(), alignItems: "center", justifyContent: "center" }}>
                <View
                  style={{
                    position: "absolute",
                    width: 12.5 * ts(),
                    height: 1.3 * ts(),
                    borderRadius: 0.65,
                    backgroundColor: fg(),
                    transform: "rotate(45deg)",
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    width: 12.5 * ts(),
                    height: 1.3 * ts(),
                    borderRadius: 0.65,
                    backgroundColor: fg(),
                    transform: "rotate(-45deg)",
                  }}
                />
              </View>
            </View>
          </View>
        </If>
      </View>
    </View>
  );
}
