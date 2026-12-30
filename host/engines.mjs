// These are the library builds embedded by the client, not dependencies to
// install inside a user's project. Keep both model adapters in agreement.
export const engineGuide = [
  'Honor the requested engine and preserve the existing preview marker when revising an HTML project. Use one library per page. Put its comment after the doctype and use the corresponding global directly.',
  'Use plain Canvas 2D with no marker for custom drawing. For general 3D, default to Three.js with <!--kite:three--> (window.THREE, r188 core only). Use WebGLRenderer. Implement controls directly because OrbitControls, PointerLockControls and other add-ons are unavailable.',
  'The sandbox blocks pointer lock, workers and persistent storage. For first-person controls, support drag to look, arrow keys and touch. Remixed games also need controls that work without pointer lock.',
  'Other offline choices are <!--kite:phaser--> (Phaser 3.90), <!--kite:matter--> (Matter 0.20 with Canvas 2D), <!--kite:rot--> (ROT.js 2.2 as ROT with Canvas 2D), and <!--kite:svg--> (SVG.js 3.2 as SVG).',
  'For <!--kite:babylon--> the BABYLON global is a compact Babylon.js 8.32 build containing only Engine, Scene, FreeCamera, Vector3, Color3, Color4, Mesh, VertexData, ShaderMaterial and TransformNode. Build geometry with VertexData and supply inline vertexSource and fragmentSource shaders. MeshBuilder and other modules are unavailable.',
  'No CDN, scripts loaded by URL, network requests or external assets. The preview supplies the library, so do not paste its source into the project.'
].join(' ')
