import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Button, Field, money, minutes } from "./index";
it("labels shared controls", () => {
  expect(
    renderToStaticMarkup(
      <Field label="Capacity" value="60" change={() => undefined} />,
    ),
  ).toContain('aria-label="Capacity"');
  expect(
    renderToStaticMarkup(<Button onPress={() => undefined}>Review</Button>),
  ).toContain("Review");
});
it("renders exact charge units", () => {
  expect(money(72000)).toBe("₹720");
  expect(minutes(1860)).toBe("31 min");
});
