import type { ViewName } from './stage'

export interface TourStop {
  title: string
  text: string
  /** Manifest ids. Any that a body lacks are skipped. */
  ids: string[]
  depth: number
  /** Side to look from. Without it the viewer picks the least covered side. */
  view?: ViewName
  /** Keep the whole body in frame. */
  whole?: boolean
  /** Make everything except `ids` faint. */
  fade?: boolean
}
export interface Tour { title: string; about: string; stops: TourStop[] }

const both = (...slugs: string[]) => slugs.flatMap(s => [`${s}.l`, `${s}.r`])
const left = (...slugs: string[]) => slugs.map(s => `${s}.l`)

const HEART = ['left-ventricle', 'right-ventricle', 'left-atrium', 'right-atrium']
const LUNGS = ['superior-lobe-of-left-lung', 'inferior-lobe-of-left-lung', 'superior-lobe-of-right-lung', 'middle-lobe-of-right-lung', 'inferior-lobe-of-right-lung']
const CORTEX = both('superior-frontal-gyrus', 'middle-frontal-gyrus', 'precentral-gyrus', 'postcentral-gyrus', 'supramarginal-gyrus', 'angular-gyrus', 'middle-temporal-gyrus', 'inferior-temporal-gyrus', 'superior-temporal-gyrus-lateral-part', 'opercular-part-of-inferior-frontal-gyrus', 'triangular-part-of-inferior-frontal-gyrus')

export const TOURS: Tour[] = [
  {
    title: 'From skin to bone', about: 'The whole body, one layer at a time.',
    stops: [
      { title: 'Skin', depth: 0, whole: true, view: 'front', ids: [], text: 'Skin is the largest organ by surface area. It keeps water in and microbes out, senses touch and temperature, and helps control body heat. Anatomists divide its surface into named regions so that they can describe exactly where something is.' },
      { title: 'Muscles', depth: 1, whole: true, view: 'front', ids: [], text: 'Skin lies on fat and fascia, pale sheets of connective tissue. With those removed too, you see muscle and tendon. Skeletal muscles can only pull, so they usually work in opposing groups: while one group shortens, the other lengthens and controls the movement.' },
      { title: 'Organs', depth: 2, whole: true, view: 'front', ids: ['liver', 'stomach', ...LUNGS], text: 'The diaphragm divides the trunk. Above it, the lungs flank the heart. Below it lie the liver, mostly on the body’s right, and the stomach, mostly on the left. Remember that the body’s left is on your right when it faces you.' },
      { title: 'Vessels and nerves', depth: 3, whole: true, view: 'front', ids: [], text: 'Arteries, veins, nerves and lymphatic vessels often travel together, reaching almost every tissue. Arteries are drawn red, veins blue and nerves yellow. These are teaching colours, not the way they look in life.' },
      { title: 'Joints and ligaments', depth: 4, whole: true, view: 'front', ids: [], text: 'Ligaments and joint capsules hold bone to bone, limiting movement to safe directions. Between most of the vertebral bodies, intervertebral discs bear load and allow the spine to bend.' },
      { title: 'Skeleton', depth: 5, whole: true, view: 'front', ids: [], text: 'An adult usually has 206 named bones, though small extra bones are common. The skeleton supports the body, protects organs, stores calcium and phosphate, and houses the marrow that makes blood cells.' },
    ],
  },
  {
    title: 'The heart and circulation', about: 'Follow the blood through the heart and around the body.',
    stops: [
      { title: 'The heart in the chest', depth: 3, view: 'front', fade: true, ids: HEART, text: 'The heart lies behind the breastbone, between the lungs, with its apex pointing down, forward and to the left. It is two pumps side by side: the right side sends blood to the lungs, the left side to the rest of the body.' },
      { title: 'Blood returns to the right atrium', depth: 3, view: 'front', fade: true, ids: ['superior-vena-cava', 'inferior-vena-cava-thoracic-part', 'inferior-vena-cava-abdominal-part', 'right-atrium'], text: 'Oxygen-poor blood returns through two great veins. The superior vena cava drains the head, neck, upper limbs and chest wall. The inferior vena cava drains everything below the diaphragm. Both open into the right atrium.' },
      { title: 'Right ventricle to lungs', depth: 3, view: 'front', fade: true, ids: ['right-ventricle', 'pulmonary-trunk', 'bifurcation-of-pulmonary-trunk', 'left-pulmonary-artery', 'right-pulmonary-artery'], text: 'Blood passes the tricuspid valve into the right ventricle, which pumps it through the pulmonary trunk. The trunk divides into a left and a right pulmonary artery. After birth these are the only arteries that normally carry oxygen-poor blood.' },
      { title: 'Back to the left side', depth: 3, view: 'back', fade: true, ids: ['left-superior-pulmonary-vein', 'left-inferior-pulmonary-vein', 'right-superior-pulmonary-vein', 'right-inferior-pulmonary-vein', 'left-atrium'], text: 'Seen from behind, the pulmonary veins, usually four, bring oxygen-rich blood from the lungs into the left atrium. It then crosses the mitral valve into the left ventricle.' },
      { title: 'Out through the aorta', depth: 3, view: 'front', fade: true, ids: ['left-ventricle', 'ascending-aorta', 'aortic-arch', 'thoracic-aorta', 'abdominal-aorta'], text: 'The thick-walled left ventricle drives blood through the aortic valve into the aorta. The aorta rises, arches backwards to the left, then descends in front of the spine to about the fourth lumbar vertebra, where it divides into the common iliac arteries.' },
      { title: 'Coronary arteries', depth: 3, view: 'front', fade: true, ids: ['left-coronary-artery', 'right-coronary-artery', 'anterior-interventricular-artery', 'circumflex-artery-of-heart'], text: 'The heart muscle has its own supply. The left and right coronary arteries arise from the ascending aorta just above the aortic valve. A blocked branch starves the muscle beyond it, which is a heart attack.' },
      { title: 'To the limbs', depth: 3, view: 'front', whole: true, fade: true, ids: ['aortic-arch', 'thoracic-aorta', 'abdominal-aorta', 'brachiocephalic-trunk', 'left-subclavian-artery', 'right-subclavian-artery', ...both('axillary-artery', 'brachial-artery', 'radial-artery', 'common-iliac-artery', 'external-iliac-artery', 'femoral-artery', 'popliteal-artery', 'posterior-tibial-artery')], text: 'The same tube changes name as it passes landmarks: subclavian, axillary, then brachial in the arm; external iliac, femoral, then popliteal in the lower limb. The radial pulse is felt at the wrist, over the end of the radius.' },
    ],
  },
  {
    title: 'Breathing', about: 'The path of air and the muscles that move it.',
    stops: [
      { title: 'Nose and throat', depth: 2, view: 'left', fade: true, ids: ['mucosa-of-nasal-cavity', 'nasopharynx', 'oropharynx', 'laryngopharynx'], text: 'Air is warmed, moistened and filtered in the nasal cavity. It then passes through the pharynx, a muscular tube divided from top to bottom into the nasopharynx, oropharynx and laryngopharynx.' },
      { title: 'The larynx', depth: 4, view: 'front', fade: true, ids: ['thyroid-cartilage', 'cricoid-cartilage', 'epiglottis', ...both('arytenoid-cartilage')], text: 'The larynx guards the airway and holds the vocal folds. The epiglottis tilts back over its entrance during swallowing. The thyroid cartilage makes the bump often called the Adam’s apple, and the cricoid below it is a complete ring.' },
      { title: 'Trachea and main bronchi', depth: 2, view: 'front', fade: true, ids: ['trachea', 'left-main-bronchus', 'right-main-bronchus'], text: 'C-shaped rings of cartilage hold the trachea open. It divides into two main bronchi. The right one is wider, shorter and more vertical, so inhaled objects lodge there more often.' },
      { title: 'The bronchial tree', depth: 2, view: 'front', fade: true, ids: ['trachea', 'left-main-bronchus', 'right-main-bronchus', 'left-superior-lobar-bronchus', 'left-inferior-lobar-bronchus', 'right-superior-lobar-bronchus', 'middle-lobar-bronchus.r', 'right-inferior-lobar-bronchus', 'intermediate-bronchus.r'], text: 'Each main bronchus splits into lobar bronchi, one for each lobe, and then into segmental bronchi. Branching continues to the microscopic alveoli, where oxygen enters the blood and carbon dioxide leaves it.' },
      { title: 'The lungs', depth: 2, view: 'front', fade: true, ids: LUNGS, text: 'The right lung has three lobes and the left has two, leaving room for the heart. Each lung is wrapped in pleura, a thin double membrane whose fluid film lets the lung slide against the chest wall.' },
      { title: 'The diaphragm', depth: 1, view: 'front', fade: true, ids: ['diaphragm'], text: 'This dome of muscle does most of the work of quiet breathing in. As it contracts it flattens, the chest cavity enlarges, pressure falls and air flows in. The phrenic nerves, from C3 to C5, supply it.' },
      { title: 'Between the ribs', depth: 1, view: 'front', fade: true, ids: both('external-intercostal-muscles', 'internal-intercostal-muscles'), text: 'The external intercostals help to raise the ribs when you breathe in. The internal intercostals mainly help to lower them in forced breathing out. Quiet breathing out needs little muscle work because the lungs recoil by themselves.' },
    ],
  },
  {
    title: 'Digestion', about: 'From the mouth to the large intestine.',
    stops: [
      { title: 'Mouth and salivary glands', depth: 2, view: 'left', fade: true, ids: ['tongue', ...both('parotid-gland', 'submandibular-gland', 'sublingual-gland')], text: 'Teeth break food up while the tongue mixes it with saliva. Three pairs of large salivary glands, the parotid, submandibular and sublingual, supply mucus and the starch-splitting enzyme amylase.' },
      { title: 'Oesophagus', depth: 2, view: 'left', fade: true, ids: ['oesophagus'], text: 'The oesophagus runs down behind the trachea and then behind the heart, and passes through the diaphragm at about the level of the tenth thoracic vertebra. Waves of contraction, called peristalsis, carry food to the stomach.' },
      { title: 'Stomach', depth: 2, view: 'front', fade: true, ids: ['stomach'], text: 'The stomach stores a meal, churns it and mixes it with acid and pepsin, which begins to digest protein. It releases the resulting fluid, chyme, into the duodenum a little at a time.' },
      { title: 'Liver, gallbladder and pancreas', depth: 2, view: 'front', fade: true, ids: ['liver', 'gallbladder', 'bile-duct', 'pancreas', 'duodenum'], text: 'The liver makes bile, which the gallbladder stores and concentrates. Bile helps the body to digest fat. The pancreas adds enzymes and alkaline fluid. Bile and pancreatic juice both enter the duodenum, the first part of the small intestine.' },
      { title: 'Small intestine', depth: 2, view: 'front', fade: true, ids: ['duodenum', 'jejunum', 'ileum'], text: 'Most digestion and absorption happens in the small intestine: duodenum, jejunum and ileum. Folds and tiny finger-like villi give it a very large surface.' },
      { title: 'Large intestine', depth: 2, view: 'front', fade: true, ids: ['ascending-colon', 'transverse-colon', 'descending-colon', 'sigmoid-colon', 'vermiform-appendix'], text: 'The colon frames the abdomen: up the right side, across, down the left, then into the S-shaped sigmoid colon. It absorbs water and salts, and its bacteria ferment fibre. The appendix hangs from its first part, at the lower right.' },
      { title: 'The portal vein', depth: 3, view: 'front', fade: true, ids: ['hepatic-portal-vein', 'superior-mesenteric-vein', 'inferior-mesenteric-vein', 'splenic-vein', 'liver'], text: 'Blood from the stomach, intestines, pancreas and spleen does not go straight back to the heart. The hepatic portal vein takes it to the liver first, which stores or processes nutrients and removes many toxins.' },
    ],
  },
  {
    title: 'The nervous system', about: 'From the brain to the nerves of the limbs.',
    stops: [
      { title: 'Cerebral cortex', depth: 3, view: 'left', fade: true, ids: CORTEX, text: 'The folded outer surface of the cerebrum handles perception, language, planning and voluntary movement. Its ridges are gyri and its grooves are sulci. Folding fits a large sheet of cortex inside the skull.' },
      { title: 'Movement and touch', depth: 3, view: 'left', fade: true, ids: both('precentral-gyrus', 'postcentral-gyrus'), text: 'The central sulcus separates two neighbouring strips. The precentral gyrus, in front, holds the primary motor cortex. The postcentral gyrus, behind, holds the primary somatosensory cortex. Each side serves mainly the opposite half of the body.' },
      { title: 'Deep in the brain', depth: 3, view: 'left', fade: true, ids: ['corpus-callosum', ...both('thalamus', 'caudate-nucleus'), 'hypothalamus'], text: 'The corpus callosum joins the two hemispheres. Below it, the thalamus relays most sensory signals to the cortex, the caudate nucleus helps to select movements, and the small hypothalamus controls temperature, hunger and many hormones.' },
      { title: 'Brainstem', depth: 3, view: 'left', fade: true, ids: both('midbrain', 'pons', 'medulla-oblongata'), text: 'Midbrain, pons and medulla oblongata connect the brain to the spinal cord. Most cranial nerves arise here, and centres in the medulla and pons control breathing, heart rate and blood pressure.' },
      { title: 'Spinal cord', depth: 3, view: 'back', fade: true, ids: ['white-matter-of-spinal-cord', 'cauda-equina'], text: 'The cord runs inside the vertebral canal and in most adults ends near the first or second lumbar vertebra. Below that level the nerve roots continue as a bundle, the cauda equina, which is Latin for horse’s tail.' },
      { title: 'Nerves of the arm', depth: 3, view: 'front', fade: true, ids: left('roots-of-brachial-plexus', 'superior-trunk-of-brachial-plexus', 'middle-trunk-of-brachial-plexus', 'inferior-trunk-of-brachial-plexus', 'median-nerve', 'ulnar-nerve', 'radial-nerve', 'musculocutaneous-nerve', 'axillary-nerve'), text: 'Nerve roots C5 to T1 weave together as the brachial plexus. From it come five main nerves of the upper limb: musculocutaneous, axillary, radial, median and ulnar.' },
      { title: 'The sciatic nerve', depth: 3, view: 'back', fade: true, ids: left('sciatic-nerve', 'tibial-nerve'), text: 'The sciatic nerve, from L4 to S3, is the thickest nerve in the body. It leaves the pelvis, runs down the back of the thigh and usually divides above the knee into the tibial and common fibular nerves.' },
    ],
  },
  {
    title: 'How the arm moves', about: 'Bones, joints, muscles and nerves of the left arm.',
    stops: [
      { title: 'Bones of the arm', depth: 5, view: 'front', fade: true, ids: left('scapula', 'clavicle', 'humerus', 'radius', 'ulna'), text: 'The clavicle and scapula attach the limb to the trunk. The humerus is the single bone of the arm. In the forearm the ulna lies on the little-finger side and the radius on the thumb side.' },
      { title: 'Shoulder joint', depth: 4, view: 'front', fade: true, ids: left('scapula', 'humerus', 'glenoid-labrum', 'articular-capsule-of-glenohumeral-joint', 'coracohumeral-ligament', 'coraco-acromial-ligament'), text: 'The round head of the humerus meets a shallow socket on the scapula. This gives the widest range of movement of any joint, at the cost of stability. A rim of fibrocartilage, the labrum, deepens the socket slightly.' },
      { title: 'Rotator cuff', depth: 1, view: 'back', fade: true, ids: left('supraspinatus-muscle', 'infraspinatus-muscle', 'teres-minor-muscle', 'subscapularis-muscle', 'scapula', 'humerus'), text: 'Four muscles hold the head of the humerus in its socket as the arm moves: supraspinatus, infraspinatus, teres minor and, on the front of the scapula, subscapularis. Tears most often affect the supraspinatus tendon.' },
      { title: 'Raising the arm', depth: 1, view: 'left', fade: true, ids: left('acromial-part-of-deltoid-muscle', 'clavicular-part-of-deltoid-muscle', 'scapular-spinal-part-of-deltoid-muscle', 'supraspinatus-muscle', 'scapula', 'humerus'), text: 'Supraspinatus helps to start abduction, lifting the arm out to the side, and the middle part of deltoid provides most of the power. To raise the arm overhead the scapula must also rotate, turned by trapezius and serratus anterior.' },
      { title: 'Bending the elbow', depth: 1, view: 'front', fade: true, ids: left('long-head-of-biceps-brachii', 'short-head-of-biceps-brachii', 'brachialis-muscle', 'brachioradialis-muscle', 'humerus', 'radius', 'ulna', 'scapula'), text: 'Brachialis, lying under biceps, is the main flexor of the elbow. Biceps brachii also flexes it and is a strong supinator, turning the palm up. Brachioradialis assists, most of all with the forearm halfway between palm up and palm down.' },
      { title: 'Straightening the elbow', depth: 1, view: 'back', fade: true, ids: left('long-head-of-triceps-brachii', 'lateral-head-of-triceps-brachii', 'medial-head-of-triceps-brachii', 'humerus', 'ulna', 'radius', 'scapula'), text: 'The three heads of triceps brachii join in one tendon on the olecranon, the point of the elbow. Triceps extends the elbow and is supplied by the radial nerve, which winds around the back of the humerus.' },
      { title: 'Turning the forearm', depth: 1, view: 'front', fade: true, ids: left('supinator', 'pronator-quadratus', 'superficial-head-of-pronator-teres', 'deep-head-of-pronator-teres', 'radius', 'ulna', 'humerus'), text: 'In pronation the radius rolls across the ulna and the palm turns back or down. Pronator quadratus and pronator teres do this. Supinator and biceps brachii reverse it.' },
    ],
  },
]
