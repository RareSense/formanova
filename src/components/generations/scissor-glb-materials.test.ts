import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyHistoryPreviewMaterials,
  markEmbeddedGltfMaterials,
} from './scissor-glb-materials';

function meshNamed(name: string, material = new THREE.MeshStandardMaterial()): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.name = name;
  return mesh;
}

describe('applyHistoryPreviewMaterials', () => {
  it('gives the materialless Shank a rich metallic fallback', () => {
    const model = new THREE.Group();
    const mesh = meshNamed('Shank');
    model.add(mesh);

    applyHistoryPreviewMaterials(model);

    const material = mesh.material as THREE.MeshStandardMaterial;
    expect(material.metalness).toBe(1);
    expect(material.roughness).toBeLessThan(0.4);
    // Same gold as CADCanvas gold18k, so history matches the Studio.
    expect(material.color.getHex()).toBe(0xffd88a);
  });

  it('uses the explicit pink semantic for Top_CenterStone_Pink', () => {
    const model = new THREE.Group();
    const mesh = meshNamed('Top_CenterStone_Pink');
    model.add(mesh);

    applyHistoryPreviewMaterials(model);

    const material = mesh.material as THREE.MeshPhysicalMaterial;
    expect(material.metalness).toBe(0);
    expect(material.transmission).toBeGreaterThan(0);
    expect(material.color.getHex()).toBe(0xf4c6c6);
  });

  it('uses a visible blue fallback for a gem without a color semantic', () => {
    const model = new THREE.Group();
    const mesh = meshNamed('CenterStone');
    model.add(mesh);

    applyHistoryPreviewMaterials(model);

    const material = mesh.material as THREE.MeshPhysicalMaterial;
    expect(material.color.getHex()).toBe(0x4f7ce0);
    expect(material.transmission).toBeGreaterThan(0);
    expect(material.roughness).toBeLessThan(0.3);
  });

  it('renders a green cabochon as a green gem, not gold', () => {
    const model = new THREE.Group();
    const mesh = meshNamed('Green cabochon');
    model.add(mesh);

    applyHistoryPreviewMaterials(model);

    const material = mesh.material as THREE.MeshPhysicalMaterial;
    expect(material.metalness).toBe(0);
    expect(material.color.getHex()).toBe(0x46c684);
  });

  it('preserves authored embedded material properties', () => {
    const authored = new THREE.MeshPhysicalMaterial({
      color: 0x123456,
      metalness: 0.35,
      roughness: 0.67,
      transmission: 0.42,
    });
    const model = new THREE.Group();
    const mesh = meshNamed('Shank', authored);
    model.add(mesh);
    markEmbeddedGltfMaterials({
      scene: model,
      parser: {
        associations: new Map([[mesh, { meshes: 0, primitives: 0 }]]),
        json: { meshes: [{ primitives: [{ material: 0 }] }] },
      },
    });

    applyHistoryPreviewMaterials(model);

    const material = mesh.material as THREE.MeshPhysicalMaterial;
    expect(material).not.toBe(authored);
    expect(material.color.getHex()).toBe(0x123456);
    expect(material.metalness).toBe(0.35);
    expect(material.roughness).toBe(0.67);
    expect(material.transmission).toBe(0.42);
  });

  it('uses the colored jewelry palette for version cards even when the GLB embeds grey clay', () => {
    const clay = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0, roughness: 0.8 });
    const model = new THREE.Group();
    const mesh = meshNamed('Shank', clay);
    model.add(mesh);
    markEmbeddedGltfMaterials({
      scene: model,
      parser: {
        associations: new Map([[mesh, { meshes: 0, primitives: 0 }]]),
        json: { meshes: [{ primitives: [{ material: 0 }] }] },
      },
    });

    applyHistoryPreviewMaterials(model, true);

    const material = mesh.material as THREE.MeshStandardMaterial;
    expect(material.color.getHex()).toBe(0xffd88a);
    expect(material.metalness).toBe(1);
  });

  it('keeps real materials on a forced-palette card when the file is marked as authored', () => {
    const blackRhodium = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 1, roughness: 0.3 });
    const pinkSapphire = new THREE.MeshPhysicalMaterial({ color: 0xe86aa6, metalness: 0, roughness: 0.05 });
    const model = new THREE.Group();
    const hoop = meshNamed('gold_black_rhodium_pave_hoop_left', blackRhodium);
    const stone = meshNamed('stone_pink_sapphire_left', pinkSapphire);
    model.add(hoop, stone);
    markEmbeddedGltfMaterials({
      scene: model,
      parser: {
        associations: new Map([[hoop, { meshes: 0, primitives: 0 }], [stone, { meshes: 1, primitives: 0 }]]),
        json: {
          asset: { extras: { formanovaMaterials: 'authored' } },
          meshes: [{ primitives: [{ material: 0 }] }, { primitives: [{ material: 1 }] }],
        },
      },
    });

    applyHistoryPreviewMaterials(model, true);

    const hoopMaterial = hoop.material as THREE.MeshStandardMaterial;
    expect(hoopMaterial).not.toBe(blackRhodium);
    expect(hoopMaterial.color.getHex()).toBe(0x2a2a2e);
    expect(hoopMaterial.roughness).toBe(0.3);
    expect((stone.material as THREE.MeshPhysicalMaterial).color.getHex()).toBe(0xe86aa6);
  });

  it('keeps a finished white gold and teal stone on a forced-palette card without the authored mark', () => {
    const whiteGold = new THREE.MeshStandardMaterial({ color: 0xdedee3, metalness: 1, roughness: 0.12 });
    const tourmaline = new THREE.MeshStandardMaterial({ color: 0x0d736b, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.75 });
    const model = new THREE.Group();
    const bail = meshNamed('BAIL', whiteGold);
    const stone = meshNamed('GEMSTONE_TOURMALINE', tourmaline);
    model.add(bail, stone);
    markEmbeddedGltfMaterials({
      scene: model,
      parser: {
        associations: new Map([[bail, { meshes: 0, primitives: 0 }], [stone, { meshes: 1, primitives: 0 }]]),
        json: {
          meshes: [{ primitives: [{ material: 0 }] }, { primitives: [{ material: 1 }] }],
          materials: [
            { name: '14K_White_Gold', pbrMetallicRoughness: { baseColorFactor: [0.871, 0.871, 0.89, 1], metallicFactor: 1 } },
            { name: 'Lagoon_Tourmaline', pbrMetallicRoughness: { baseColorFactor: [0.051, 0.451, 0.42, 0.749], metallicFactor: 0 } },
          ],
        },
      },
    });

    applyHistoryPreviewMaterials(model, true);

    expect((bail.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xdedee3);
    expect((stone.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x0d736b);
  });

  it('still paints pipeline placeholder and grey clay materials with the palette', () => {
    const model = new THREE.Group();
    const shank = meshNamed('Shank', new THREE.MeshStandardMaterial({ color: 0xffffff }));
    const clay = meshNamed('Head', new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0 }));
    model.add(shank, clay);
    markEmbeddedGltfMaterials({
      scene: model,
      parser: {
        associations: new Map([[shank, { meshes: 0, primitives: 0 }], [clay, { meshes: 1, primitives: 0 }]]),
        json: {
          meshes: [{ primitives: [{ material: 0 }] }, { primitives: [{ material: 1 }] }],
          materials: [
            { name: 'formanova_metal', pbrMetallicRoughness: { metallicFactor: 1 } },
            { name: 'clay', pbrMetallicRoughness: { baseColorFactor: [0.47, 0.47, 0.47, 1], metallicFactor: 0 } },
          ],
        },
      },
    });

    applyHistoryPreviewMaterials(model, true);

    expect((shank.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xffd88a);
    expect((clay.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xffd88a);
  });

  it('still gives the palette to a part without a material in a file marked as authored', () => {
    const model = new THREE.Group();
    const mesh = meshNamed('Shank');
    model.add(mesh);
    markEmbeddedGltfMaterials({
      scene: model,
      parser: {
        associations: new Map([[mesh, { meshes: 0, primitives: 0 }]]),
        json: { asset: { extras: { formanovaMaterials: 'authored' } }, meshes: [{ primitives: [{}] }] },
      },
    });

    applyHistoryPreviewMaterials(model, true);

    expect((mesh.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xffd88a);
  });

  it('ignores any other marker value and keeps forcing the palette', () => {
    for (const extras of [undefined, {}, { formanovaMaterials: 'clay' }, { formanovaMaterials: true }]) {
      const clay = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0, roughness: 0.8 });
      const model = new THREE.Group();
      const mesh = meshNamed('Shank', clay);
      model.add(mesh);
      markEmbeddedGltfMaterials({
        scene: model,
        parser: {
          associations: new Map([[mesh, { meshes: 0, primitives: 0 }]]),
          json: { asset: { extras }, meshes: [{ primitives: [{ material: 0 }] }] },
        },
      });

      applyHistoryPreviewMaterials(model, true);

      expect((mesh.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xffd88a);
    }
  });

  it('carries the authored mark through a scene clone, as the preview cache does', () => {
    const authored = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 1, roughness: 0.3 });
    const model = new THREE.Group();
    const mesh = meshNamed('clasp_arm', authored);
    model.add(mesh);
    markEmbeddedGltfMaterials({
      scene: model,
      parser: {
        associations: new Map([[mesh, { meshes: 0, primitives: 0 }]]),
        json: { asset: { extras: { formanovaMaterials: 'authored' } }, meshes: [{ primitives: [{ material: 0 }] }] },
      },
    });

    const copy = model.clone(true);
    applyHistoryPreviewMaterials(copy, true);

    expect(((copy.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x2a2a2e);
  });

  it('renders glass windows clear, not as a blue gem or gold', () => {
    for (const name of ['crystal_glass_window', 'glass.stl', 'locket_window']) {
      const model = new THREE.Group();
      const mesh = meshNamed(name);
      model.add(mesh);

      applyHistoryPreviewMaterials(model, true);

      const material = mesh.material as THREE.MeshPhysicalMaterial;
      expect(material.metalness).toBe(0);
      expect(material.transparent).toBe(true);
      expect(material.opacity).toBeLessThan(0.3);
      expect(material.transmission).toBe(0);
      expect(material.color.getHex()).toBe(0xffffff);
    }
  });
});

describe('applyHistoryPreviewMaterials with baked textures', () => {
  it('keeps a textured GLB (and its untextured accents) as authored under the jewelry palette', () => {
    const model = new THREE.Group();
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    const silver = new THREE.MeshStandardMaterial({ map: tex, aoMap: new THREE.Texture(), normalMap: new THREE.Texture() });
    const body = meshNamed('bulldog_body', silver);
    const nose = meshNamed('nose', new THREE.MeshStandardMaterial({ color: 0x050505 }));
    body.userData.__historyHasEmbeddedGltfMaterial = true;
    nose.userData.__historyHasEmbeddedGltfMaterial = true;
    model.add(body, nose);

    applyHistoryPreviewMaterials(model, true);

    const kept = body.material as THREE.MeshStandardMaterial;
    expect(kept.map).toBe(tex);
    expect(kept.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(kept.aoMap).not.toBeNull();
    expect(kept.normalMap).not.toBeNull();
    expect((nose.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x050505);
  });
});
