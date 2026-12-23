export interface Credit { title: string; text: string; licence?: string; url?: string }

export const DISCLAIMER = 'For education only, not medical advice.'

export const CREDITS: Credit[] = [
  {
    title: 'Z-Anatomy',
    text: 'The libre 3D atlas of anatomy, by Gauthier Kervyn and contributors. Source of the skeleton, muscles, vessels, nerves, most organs and the names. Changed here: corrected some names, simplified the meshes, recoloured them, divided the bowel into its parts, and reshaped the set to fit the female body.',
    licence: 'CC BY-SA 4.0',
    url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy',
  },
  {
    title: 'BodyParts3D',
    text: 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. The scan-based model that Z-Anatomy is built on.',
    licence: 'CC BY 4.0',
    url: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html',
  },
  {
    title: 'Human Reference Atlas',
    text: '3D Reference Organ Sets for United, Female and Male, v1.10, by the HuBMAP Consortium, based on the Visible Human Project of the US National Library of Medicine. Source of the female skin, breast, uterus, ovaries and bladder, and of the kidneys in both bodies. Changed here: simplified, renamed, recoloured and moved to fit.',
    licence: 'CC BY 4.0',
    url: 'https://humanatlas.io/3d-reference-library',
  },
  {
    title: 'Cranial Nerves and Foramina',
    text: 'By the University of Dundee, CAHID. Used by Z-Anatomy as a reference for the cranial nerves.',
    licence: 'CC BY 4.0',
  },
  {
    title: 'Descriptions',
    text: 'Written for this site with the help of AI language models, using Wikipedia articles as reference, then checked twice by other AI models. They have not been reviewed by an anatomist. Each entry links to its Wikipedia article where there is one.',
    licence: 'CC BY-SA 4.0',
    url: 'https://en.wikipedia.org/wiki/Human_anatomy',
  },
  {
    title: 'How exact is it?',
    text: 'Each body is a composite, not one person. The female muscles, vessels, nerves and most bones are the male set fitted to a female skeleton and skin, so their course is right but fine detail is approximate. The inner ear and the female urethra are simplified shapes drawn for this site. Real anatomy varies from person to person.',
  },
  {
    title: 'This site',
    text: 'The code and the adapted 3D data are shared under the same licence as Z-Anatomy, so you may reuse them with credit.',
    licence: 'CC BY-SA 4.0',
    url: 'https://github.com/hRupanjan/human-anatomy',
  },
]
