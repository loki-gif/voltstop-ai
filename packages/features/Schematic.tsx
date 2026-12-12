import React, { useState } from "react";
import { View } from "react-native";
import Svg, { Path, Ellipse, G } from "react-native-svg";
import { Minus, Plus, Zap } from "lucide-react-native";
import { T, s, Button, lime, white, ink, muted } from "../ui";
const points = [
  ["Oak", 9, 72],
  ["River", 36, 49],
  ["Hill", 58, 60],
  ["Lake", 76, 33],
  ["Bay", 91, 23],
] as const;
const road =
  "M72 216 C128 225 127 158 182 162 S225 116 288 147 S338 217 390 189 Q418 172 464 180 C530 199 548 98 608 99 S672 46 728 69";
export function Schematic({
  station,
  pick,
  embedded = false,
}: {
  station?: string;
  pick: (name: string) => void;
  embedded?: boolean;
}) {
  const [zoom, set] = useState(1);
  return (
    <View
      style={{
        height: 245,
        overflow: "hidden",
        borderRadius: 16,
        backgroundColor: "#182922",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: "100%",
          height: "100%",
          transform: [{ scale: zoom }],
        }}
      >
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 800 300"
          preserveAspectRatio="none"
        >
          <Path
            d="M0 0H308 Q308 86 222 87 T18 250H0Z M800 300H404 Q486 241 589 216 T800 104Z"
            fill="#203b2f"
          />
          {[
            [55, 25],
            [212, 322],
            [658, 301],
            [487, -100],
            [811, 99],
          ].map(([x, y], i) => (
            <G key={i} transform={`translate(${x},${y}) rotate(-26)`}>
              {Array.from({ length: 13 }, (_, k) => (
                <Ellipse
                  key={k}
                  cx={k * 3}
                  cy={0}
                  rx={23 + k * 17}
                  ry={11 + k * 10}
                  stroke="#395344"
                  opacity={0.48}
                  fill="none"
                />
              ))}
            </G>
          ))}
          <Path
            d="M290 -20 C415 63 214 71 309 163 S312 222 385 330"
            stroke="#265160"
            strokeWidth="21"
            fill="none"
          />
          <Path
            d="M0 128L130 144L230 60L532 32L711 178L840 192 M629 320L520 158L422 94L364 0 M90 320L250 220L436 240L640 129L800 133 M0 249L148 295L209 150L170 0"
            stroke="#49554c"
            strokeWidth="3"
            fill="none"
          />
          <Path d={road} stroke="#111e17" strokeWidth="12" fill="none" />
          <Path d={road} stroke={lime} strokeWidth="5" fill="none" />
        </Svg>
        {points.map(([name, x, y], i) => {
          const on = station === name,
            stop = i > 0 && i < 4;
          return (
            <View
              key={name}
              style={{
                position: "absolute",
                left: `${x}%`,
                top: `${y}%`,
                width: 64,
                alignItems: "center",
                marginLeft: -32,
                marginTop: -14,
                gap: 3,
              }}
            >
              <Button
                disabled={!stop}
                label={name}
                onPress={() => pick(name)}
                style={{
                  backgroundColor: on ? lime : ink,
                  borderColor: on ? lime : white,
                  borderRadius: 19,
                  width: 29,
                  height: 29,
                  paddingHorizontal: 0,
                  paddingVertical: 0,
                  opacity: 1,
                }}
              >
                {stop ? (
                  <Zap
                    size={16}
                    fill={on ? ink : lime}
                    color={on ? ink : lime}
                  />
                ) : (
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 10,
                      backgroundColor: white,
                    }}
                  />
                )}
              </Button>
              <View
                style={{
                  paddingHorizontal: 5,
                  backgroundColor: "#111a16da",
                  borderRadius: 5,
                }}
              >
                <T bold size={12} color={on ? lime : white}>
                  {name}
                </T>
              </View>
            </View>
          );
        })}
      </View>
      {!embedded && (
        <>
          <View
            style={[
              s.row,
              {
                position: "absolute",
                left: 12,
                top: 12,
                backgroundColor: ink,
                padding: 8,
                borderRadius: 8,
              },
            ]}
          >
            <T color={muted} size={11}>
              Seeded route · schematic
            </T>
          </View>
          <View style={{ position: "absolute", bottom: 10, right: 10, gap: 4 }}>
            {[1, -1].map((n) => (
              <Button
                label={n === 1 ? "Zoom in" : "Zoom out"}
                key={n}
                style={{ paddingHorizontal: 8 }}
                onPress={() => set(Math.min(1.4, Math.max(1, zoom + n * 0.2)))}
              >
                {n === 1 ? (
                  <Plus color={white} size={14} />
                ) : (
                  <Minus color={white} size={14} />
                )}
              </Button>
            ))}
          </View>
        </>
      )}
    </View>
  );
}
