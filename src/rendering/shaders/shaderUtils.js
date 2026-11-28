const lineMatcher = /uniform sampler2D sampler_(?:.+?);/g;
const samplerMatcher = /uniform sampler2D sampler_(.+?);/;

// MilkDrop 2 compiled preset shaders as HLSL for Direct3D 9, whose log, rsq and
// pow-by-log/exp instructions use the absolute value of their operand. GLSL
// leaves these functions undefined for a negative operand, and strict drivers
// (ANGLE on D3D11, Mesa freedreno) return NaN, which renders black.
const hlslMathMatcher = /\b(pow|sqrt|inversesqrt|log2|log)\s*\(/g;
// The HLSL compiler turns pow with one of these literal exponents into
// multiplications (and rcp), which keep the sign of the base. Other literal
// exponents (7, -5, 0.5, mixed vectors, ...) go through log/exp and lose it.
const signedPowExponents = [1, 3, 5, -1, -3];
const numberLiteral = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
const vectorLiteral = /^[iu]?vec[234]\((.*)\)$/;

function powKeepsSign(exponent) {
  const text = exponent.replace(/\s+/g, "");
  const vector = text.match(vectorLiteral);
  const parts = vector ? vector[1].split(",") : [text];
  if (!parts.every((p) => numberLiteral.test(p))) {
    return false;
  }
  const values = parts.map(Number);
  return (
    values.every((v) => v === values[0]) &&
    signedPowExponents.indexOf(values[0]) > -1
  );
}

// The closing parenthesis and first top-level comma of a call whose argument
// list starts at index `start`.
function callArguments(text, start) {
  let depth = 1;
  let comma = -1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "(") {
      depth++;
    } else if (c === ")") {
      depth--;
      if (depth === 0) {
        return { close: i, comma };
      }
    } else if (c === "," && depth === 1 && comma < 0) {
      comma = i;
    }
  }
  return null;
}

export default class ShaderUtils {
  // pow(x, y) -> pow(abs(x), y), and sqrt, inversesqrt, log and log2 likewise,
  // so a converted preset computes what MilkDrop computed (projectM's HLSL
  // converter emits the same abs() calls).
  static applyHLSLMath(text) {
    if (!text) {
      return text;
    }
    const insertions = [];
    hlslMathMatcher.lastIndex = 0;
    let match;
    while ((match = hlslMathMatcher.exec(text))) {
      const start = hlslMathMatcher.lastIndex;
      const args = callArguments(text, start);
      if (!args) {
        continue;
      }
      if (match[1] === "pow") {
        if (
          args.comma < 0 ||
          powKeepsSign(text.substring(args.comma + 1, args.close))
        ) {
          continue;
        }
        insertions.push([start, "abs("], [args.comma, ")"]);
      } else {
        insertions.push([start, "abs("], [args.close, ")"]);
      }
    }
    insertions.sort((a, b) => a[0] - b[0]);
    let out = "";
    let at = 0;
    for (let i = 0; i < insertions.length; i++) {
      out += text.substring(at, insertions[i][0]) + insertions[i][1];
      at = insertions[i][0];
    }
    return out + text.substring(at);
  }

  static getShaderParts(t) {
    const sbIndex = t.indexOf("shader_body");
    if (t && sbIndex > -1) {
      const beforeShaderBody = t.substring(0, sbIndex);
      const afterShaderBody = t.substring(sbIndex);
      const firstCurly = afterShaderBody.indexOf("{");
      const lastCurly = afterShaderBody.lastIndexOf("}");
      const shaderBody = afterShaderBody.substring(firstCurly + 1, lastCurly);
      return [beforeShaderBody, shaderBody];
    }

    return ["", t];
  }

  static getFragmentFloatPrecision(gl) {
    if (
      gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision >
      0
    ) {
      return "highp";
    } else if (
      gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.MEDIUM_FLOAT)
        .precision > 0
    ) {
      return "mediump";
    }
    return "lowp";
  }

  static getUserSamplers(text) {
    const samplers = [];
    const lineMatches = text.match(lineMatcher);
    if (lineMatches && lineMatches.length > 0) {
      for (let i = 0; i < lineMatches.length; i++) {
        const samplerMatches = lineMatches[i].match(samplerMatcher);
        if (samplerMatches && samplerMatches.length > 0) {
          const sampler = samplerMatches[1];
          samplers.push({ sampler });
        }
      }
    }
    return samplers;
  }
}
