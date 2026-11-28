import { describe, test, expect } from "@jest/globals";
import ShaderUtils from "../../src/rendering/shaders/shaderUtils.js";

const fix = ShaderUtils.applyHLSLMath;

describe("ShaderUtils.applyHLSLMath", () => {
  test("wraps the operand of pow, sqrt, inversesqrt, log and log2 in abs()", () => {
    expect(fix("ret = pow ((1.0/(z)), 0.2);")).toBe(
      "ret = pow (abs((1.0/(z))), 0.2);"
    );
    expect(fix("a = pow(x, vec3(1.0, 1.8, 4.0));")).toBe(
      "a = pow(abs(x), vec3(1.0, 1.8, 4.0));"
    );
    expect(
      fix("a = sqrt(dot (q, q)) + inversesqrt(w) + log (v) + log2(u);")
    ).toBe(
      "a = sqrt(abs(dot (q, q))) + inversesqrt(abs(w)) + log (abs(v)) + log2(abs(u));"
    );
  });

  test("handles nested calls", () => {
    expect(fix("a = pow(sqrt(b), 0.5);")).toBe(
      "a = pow(abs(sqrt(abs(b))), 0.5);"
    );
    expect(fix("a = pow(pow(b, 0.5), q);")).toBe(
      "a = pow(abs(pow(abs(b), 0.5)), q);"
    );
  });

  test("keeps the sign where the HLSL compiler multiplies the exponent out", () => {
    // fxc (ps_3_0) emits mul/rcp for these, so the sign of x survives.
    for (const e of [
      "1.0",
      "3.0",
      "5.0",
      "-1.0",
      "-3.0",
      "3",
      "vec3(3.0, 3.0, 3.0)",
      "vec2(5.0)",
    ]) {
      const src = `a = pow(x, ${e});`;
      expect(fix(src)).toBe(src);
    }
  });

  test("wraps exponents the HLSL compiler evaluates with log/exp", () => {
    // fxc (ps_3_0) emits log/exp for these, which use |x|.
    for (const e of [
      "7.0",
      "9.0",
      "-5.0",
      "0.5",
      "1.5",
      "vec3(3.0, 2.0, 1.0)",
      "q",
    ]) {
      expect(fix(`a = pow(x, ${e});`)).toBe(`a = pow(abs(x), ${e});`);
    }
    // Even exponents give the same result either way; they are wrapped.
    expect(fix("a = pow(x, 2.0);")).toBe("a = pow(abs(x), 2.0);");
  });

  test("leaves other identifiers and empty text alone", () => {
    const src =
      "a = my_pow(b, 0.5) + powx(c) + logo(d) + texture(sampler_main, uv).x;";
    expect(fix(src)).toBe(src);
    expect(fix("")).toBe("");
    expect(fix(undefined)).toBe(undefined);
  });
});
