import typescript from "@rollup/plugin-typescript";
import nodeResolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";

export default {
  input: "src/plugin.ts",
  output: {
    file: "com.nerocrux.claude-usage.sdPlugin/bin/plugin.js",
    format: "es",
    sourcemap: false
  },
  plugins: [
    typescript({ sourceMap: false }),
    nodeResolve({ preferBuiltins: true }),
    commonjs()
  ],
  external: []
};
