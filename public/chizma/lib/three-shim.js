/* three.js r160 (ES modul) ni eski kod kutgan global `THREE` obyektiga aylantiradi.
   Sayt bo'laklari `THREE.OrbitControls`, `THREE.EffectComposer` kabi eski nomlardan foydalanadi —
   shu yerda hammasi bitta oddiy obyektga yig'iladi va r128 dagi xatti-harakat saqlanadi:
   • ColorManagement o'chiq, eski yorug'lik birliklari (useLegacyLights) — ranglar va yorug'lik avvalgidek;
   • PointLight/SpotLight decay sukut bo'yicha 1 (r128 dagi kabi);
   • GLTFExporter.parse(input, onDone, options) eski chaqiruv tartibi;
   • LuminanceFormat o'rniga RedFormat. */
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { GLTFLoader as GLTFLoaderBase } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { MaskPass, ClearMaskPass } from "three/addons/postprocessing/MaskPass.js";
import { SSAARenderPass } from "three/addons/postprocessing/SSAARenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CopyShader } from "three/addons/shaders/CopyShader.js";
import { LuminosityHighPassShader } from "three/addons/shaders/LuminosityHighPassShader.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { VignetteShader } from "three/addons/shaders/VignetteShader.js";
import { HueSaturationShader } from "three/addons/shaders/HueSaturationShader.js";
import { BrightnessContrastShader } from "three/addons/shaders/BrightnessContrastShader.js";
import { GammaCorrectionShader } from "three/addons/shaders/GammaCorrectionShader.js";
import { ACESFilmicToneMappingShader } from "three/addons/shaders/ACESFilmicToneMappingShader.js";

const THREE = Object.assign({}, T);
THREE.ColorManagement.enabled = false;          // r128 dagi ranglar (keyingi bosqichda yoqiladi)
if (!("LuminanceFormat" in THREE)) THREE.LuminanceFormat = T.RedFormat;
if (!("RGBFormat" in THREE)) THREE.RGBFormat = T.RGBAFormat;

class PointLight extends T.PointLight { constructor(c, i, d, decay){ super(c, i, d, decay === undefined ? 1 : decay); } }
class SpotLight extends T.SpotLight { constructor(c, i, d, a, p, decay){ super(c, i, d, a, p, decay === undefined ? 1 : decay); } }
class WebGLRenderer extends T.WebGLRenderer {
  constructor(o){ super(o); this.useLegacyLights = true; }
}
// siqilgan (EXT_meshopt_compression) modellarni ham o'qisin
// Draco bilan siqilgan modellar (Blender eksportidagi «Compression») — dekoder saytning o'zida (lib/draco/), birinchi kerak bo'lganda yuklanadi
let draco = null;
const getDraco = () => { if (!draco){ draco = new DRACOLoader(); draco.setDecoderPath(new URL("lib/draco/", document.baseURI).href); } return draco; };
class GLTFLoader extends GLTFLoaderBase { constructor(m){ super(m); this.setMeshoptDecoder(MeshoptDecoder); this.setDRACOLoader(getDraco()); } }
class GLTFExporterCompat extends GLTFExporter {
  parse(input, onDone, a, b){
    if (a && typeof a === "object") return super.parse(input, onDone, e => console.error("GLTFExporter", e), a);
    return super.parse(input, onDone, a, b);
  }
}
Object.assign(THREE, { PointLight, SpotLight, WebGLRenderer, GLTFExporter: GLTFExporterCompat,
  OrbitControls, TransformControls, GLTFLoader, DRACOLoader, SkeletonUtils: Object.assign({}, SkeletonUtils),
  EffectComposer, Pass, FullScreenQuad, RenderPass, ShaderPass, MaskPass, ClearMaskPass, SSAARenderPass, UnrealBloomPass, GTAOPass, BokehPass, OutputPass,
  CopyShader, LuminosityHighPassShader, FXAAShader, VignetteShader, HueSaturationShader, BrightnessContrastShader,
  GammaCorrectionShader, ACESFilmicToneMappingShader });
// FBX yuklovchi kerak bo'lganda yuklanadi
THREE.loadFBX = async () => { if (!THREE.FBXLoader){ const m = await import("three/addons/loaders/FBXLoader.js"); THREE.FBXLoader = m.FBXLoader; } return THREE.FBXLoader; };
window.THREE = THREE;
if (window.__threeResolve) window.__threeResolve(THREE);
