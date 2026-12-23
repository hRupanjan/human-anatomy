export interface Credit { title: string; text: string; licence?: string; url?: string }

export const DISCLAIMER = 'For education only, not medical advice.'

export const CREDITS: Credit[] = [
  {
    title: 'MakeHuman Community',
    text: 'Manuel Bastioni, Data Collection AB, Joel Palmius, Jonas Hauquier and contributors. We fitted the hm08 head and young adult shape targets to the atlas, including targets for the face outline, chin, cheeks, brow, eyelids, nose and lips. We transferred regional labels and adapted the young male and female skin maps, short04 and ponytail01 hair, eyebrow003 and eyelashes01. The eyes and teeth remain from Z-Anatomy.',
    licence: 'CC0 1.0',
    url: 'https://www.makehumancommunity.org/',
  },
  { title: 'Photo Studio 01', text: 'Studio environment HDRI by Poly Haven.', licence: 'CC0 1.0', url: 'https://polyhaven.com/a/photo_studio_01' },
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
    text: '3D Reference Organ Sets for United, Female and Male, v1.10, by the HuBMAP Consortium, based on the Visible Human Project of the US National Library of Medicine. Source of the female skin, breast, uterus, ovaries and bladder, of the kidneys in both bodies, and of the placenta. Changed here: simplified, renamed, recoloured and moved to fit.',
    licence: 'CC BY 4.0',
    url: 'https://humanatlas.io/3d-reference-library',
  },
  {
    title: 'Pediatric-CT-SEG',
    text: 'CT scans of children with organs outlined by experts, by P. Jordan and colleagues, from The Cancer Imaging Archive, doi 10.7937/TCIA.X0H0-1706. Source of the organs in Growing up and, resized, in Before birth. Changed here: turned the outlines into smooth surfaces and sized them to the average for each age. The outlines of skin, breasts and sex glands in the collection were not used.',
    licence: 'CC BY 4.0',
    url: 'https://doi.org/10.7937/TCIA.X0H0-1706',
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
    text: 'Each body is a composite, not one person. The female muscles, vessels, nerves and most bones are the male set fitted to a female skeleton and skin, so their course is right but fine detail is approximate; her hip and leg muscles are her own, from the Visible Human Female. The thoracic duct, cisterna chyli and right lymphatic duct are drawn from published descriptions. The flow of blood, lymph and brain fluid is shown along the centre of each vessel, in the usual direction, and much slower than in life; food, air and urine follow the digestive tract, airways and urinary tract the same way. The pin shows a prick travelling along the nerves to the spinal cord and brain using typical conduction speeds, so the times show the order and rough size, not the exact values for any one person; the cauda equina and the lumbar and sacral plexuses on that route are drawn from published anatomy. Movements bend every layer around simple joints, so skin creases are approximate, and they show one typical pair of muscle groups, not every muscle that helps. The common problems are for learning, not for diagnosis; they were written from NHS, Merck Manual and other public health pages, which each one cites, and checked by a second model. The inner ear and the female urethra are simplified shapes drawn for this site. Real anatomy varies from person to person.',
  },
  {
    title: 'Growing up and Before birth',
    text: 'The skeleton and brain of children and babies are the adult ones, resized part by part to published average proportions. The embryos are scans, credited below. The fetus, uterus, cord and first cells are models built from published measurements, not scans. Each stage says how it was made under About this stage. Children are shown only as organs and skeleton inside a plain outline. Between stages the body is worked out from the models on either side: bones move from one to the other, organs change size and place, and height and weight follow the WHO growth standards and reference and the CDC growth charts.',
  },
  {
    title: 'Embryos, weeks 5 to 10 of pregnancy',
    text: 'Surface scans of embryos at Carnegie stages 12, 14, 16, 18, 20 and 23 from the Carnegie Collection, shared by NIH 3D. Changed here: turned upright and resized to the typical length for each stage.',
    licence: 'CC BY 4.0',
    url: 'https://3d.nih.gov/entries/3DPX-016950',
  },
  {
    title: 'Female hip and leg muscles',
    text: 'Visible Human Female lower limb models by T. E. Andreassen and colleagues, University of Denver, Scientific Data 2023, doi 10.1038/s41597-022-01905-2. Changed here: fitted onto this female skeleton bone by bone.',
    licence: 'CC BY 4.0',
    url: 'https://doi.org/10.56902/COB.vh.2022.0',
  },
  {
    title: 'Body fat',
    text: 'A model, not a scan. Fat is added under the skin where people usually gain it first, around the belly in men and on the hips, thighs and breasts in women, in the amount that gives the weight shown. Muscles, bones and organs stay as they are, and fat around the organs is not drawn. Healthy ranges for ages 20 to 39 are from Gallagher and others, American Journal of Clinical Nutrition, 2000.',
  },
  {
    title: 'Movement',
    text: 'Movements are simplified illustrations. The fist bends the hand as a stand-in for finger flexion; walking shows an alternating gait.',
  },
  {
    title: 'This site',
    text: 'The code and the adapted 3D data are shared under the same licence as Z-Anatomy, so you may reuse them with credit.',
    licence: 'CC BY-SA 4.0',
    url: 'https://github.com/hRupanjan/human-anatomy',
  },
]
