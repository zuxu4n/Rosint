import { useState, useCallback, useEffect, useMemo, useRef, Component } from "react";
import { normalizeUsername } from "./normalizeUsername.js";
import { blocklist } from "./blocklist.js";
import { hiddenItemFilter, hidePageItems } from "./hiddenItems.js";
import { createPostLookup, fetchWithBackoff } from "./postLookup.js";
import { downloadJson, exportHistory } from "./historyExport.js";
import { arcticFirst } from "./arcticFirst.js";
import DowntimeNotice from "./DowntimeNotice.jsx";

// Set to false once the site is back up to stop showing the downtime popup.
const SITE_DOWN = true;

// ─── API Config ───────────────────────────────────────────────────────────────

const ARCTIC   = "https://arctic-shift.photon-reddit.com";
const PULLPUSH = "https://api.pullpush.io";
const REDDIT_BASE = "https://www.reddit.com";
const LIMIT = 100;

// Parent posts for comment cards, batched and cached by ID.
const lookupPost = createPostLookup({ base: ARCTIC });

// Usernames that have requested removal. Lowercase, no "u/" prefix.
// Adding a name here makes the site refuse to query the archives for it.
// SHA-256 hashes of removed usernames (lowercased, "u/" stripped).
// Hashed so the names appear nowhere in the repo or the shipped bundle.
const BLOCKED_HASHES = [
    "8bd59e71d4a48c92f73d33cfb78ef5a269522357c0588b4b9445d47aaca52405",
    "b8d2f2804ee639cb85854c23f923c62e9885c109de66f38ba54defdfb6e1660c",
    "583be79a3d8aee4309ba3d41d01422159077cc8aae9de40595c1f2831a38f8da",
    "bec537572fbafac5d44dfb065d815ebd4d21861e93587c358e75b0d2ef8dbba6",
    "af73b329e7b4d79252e07829c5a9634d3d48e199a306bff3e6904e9588a29a1e",
    "7d63776df7e0f3f0b2887c712f06c6ef2ec232f24dee686d0af3e0b9664acb89",
    "13cdc20417809368f182116d8003c138f44dbf58f8a8f95fe4b8375613246313",
    "7ffb36a07c0c8505032b119f0db6cc1851dbbfac30f8aefd3702b58d160c9d3f",
    "f677d7f57fd90e759d40372ff796563d240c184be9cf3676c820dd1cf5a17461",
    "7d42355a149b227b525a246d624bdf4351f3059d457095077372a8b64b0609b7",
    "dd3e1d8fc94877e1970764a7075c1616c6bd02f480e7b4c2e63ac4f00364f925",
    "ae27b421885247f764ee8753cf7c3e3a3b1c1963618a27a18683347766255e94",
    "23619d18b6f19ec12fd864c23c4d0ffc1214c25b5a55ec5998ddc6ddeef9df47",
    "93b378a0b8911af4d5395bb88ddcfbc81f76cc6e8c40defabdcc145e2d022c88",
    "040cff49d19c5134ccc4cb1a239e199f188a46c42d5cc3e594f7ca7d003daf2e",
    "17a2b6d95d245f38b387b2e7131af50f39f88943fdec91940038ed4f5f5eb3fb",
    "2a4c3a5844c8689713583c6af2df8f257b9d17e718dfefa060043799e6e45e17",
    "29a1c927cf8f595f9adb6551c6cb633c0bf0024541459f73db99a295e5e99e24",
    "084d1c94a29de378aa8490e420dff45c429a48493eb7a975a70bddcc32003526",
    "79d21778a44478aa491753befc4fd8f170e1e4b66123549481a7f984caa0ce8d",
    "da0d42d0b53e491d1c0acf8480f8d73ac4b264ae6b7cdf08f59bab1afb39dc02",
    "5b90dd4eca41403b8954709c286127f76f6d56aaf235db020ebba53a11fc0132",
    "d8d0d3a78028ae99d6cc5cf98c846332daeb9865fd1d54f3deee135844a67d5d",
    "4ffd5cbb86357bcfae141ac6e4859cdd9985dad3116c22feb30e486ae4d379d2",
    "d336a76c9607e41bc72134037cc1e8818d6548550eb9de32384a6123b50464bd",
    "756552c5903fd2fb88d8cb9f398eb0ec429e6b7e2581455197c82adaf1ded3ec",
    "26653de8bd258a0c348b9b3e3bc92235be6e0a09a1656e5365070f4fc6528889",
    "c23033e8d65daeca5b8878fac380c6a88119140fa9168f63c0940aa2d77a5b6d",
    "736cb54695611602105f36c7ecfa50cc0c2dc203f739679b884657c526568567",
    "3f000e3cb52822a4790325a4e7d1925134238d158ae09129d23aee30e07b1e49",
    "41791bd986b32b7ef22c43687802b23a9b5bcd1cfaff75d37f44806c71bfec44",
    "fff65ed78c51bacf83c6ef0b58bfb4ea387273c8f336b4693d10597dad14034d",
    "8ff9e4dc6fa5ceb7ab4f7bfb31253f63b56fd7fad26f943f383989fe4518dd86",
    "8f596967a0dd7d76d4fe653eeda763d475d0e29734c7d2e70948aeb7cbcca089",
    "8e1bb9c645ad76c3085cff5272f85230acaeb5d47cc2b214c37381abbd42a96a",
    "98a8a752238eef907f9e69bdd2ef8a802d2846b20e0eba85efbd8fe7f7f37f73",
    "92a656b3b5e41de62a21fdc03953d53f9b5698c8a39a7effb2660bb52034c20b",
    "45c4f2d945d857b55363f7d3229e4e6e14a0b61ead60af9aaf7a8a2ede136fe3",
    "2ff45adab30d7c6e0b5690c36498916c35e796365f2b3d8e06297d3f8a647642",
    "436fb7acf92e3fe749226f39452ca2cdb77905cb3c844c30392bb125ecd68572",
    "7dd1634e9c3658f9ba83126298fb6abc3cf80d42c98975e63b0fec1016181d0f",
    "aa1ce5a250dfea9a6a896e4c286f5455f4df4265d231ad1e81b62e58782d4c42",
    "cbb246910799a45592bf6e5c56689eaf4c5f126e0ab15a0d9fe2561828dfbbc8",
    "01028ef25029a0f7980fe4f7913dbd4971fd7f57546cd84d317e30d963f69d88",
    "6b01a248ecd6c229aec29c799f2282841da8d5d0310db0a5178ac2e2cfc59c9f",
    "0606cacac6070843928fee448c74023c497f84fd8fe9792c70928910a4552dc0",
    "c0a520b1a48cee4cbda1c8c6d7a53660f774e20459dc536726a6d37bdd57cb31",
    "68aa629eecb8a4be931a406714d01108e1dc271f36fa4d7a625a6aea051979f9",
    "f1db369cdb945be52691345a150978897a9f51d8f4780be67f8a042860df89f9",
    "eee98ebf4a5a27181cbdfe07fc6e134d6f69f6459458d28cb918791b5dde9b15",
    "148682b6ec13b5a2d7c3af93504940e172ffb9ecd8939852b6e9dcfa75be7ec0",
    "378014fb44e18c9adcad0dc6748bec267ddcd8efa21e48bf2b35b4985b0d3e7f",
    "a8519803b3bd803fe06c7d33e128baab28daf61b8e9272dd9101664528e8cb6e",
    "812a2a2a218e67e29e7953ec64f784f93bf8e3e5b472ec0c3c380ec834bbccef",
    "f791fcc22d559470bc7427ff5003c3583cd8fe423361ce7b6e254b7eb82f2696",
    "60cbf58bbe7db7da0910f2e55eecf0602b08612234429a79731a5b6a6e7bb613",
    "5c8eaa30e52203f4ba1636c4055706afad818d7ec6b7475fdb319cf537ac0e71",
    "2317b657e1713844acfe0195ee45a7af0d7d48dbd1ecfd094603c6dbcd7491f7",
    "209f4cde08a9cbaf362d0304a5589f9bd87944d36f12329e893a0b30a9e054b5",
    "401d71835b22f55c5a52bd7b2a4d9c9cd42c8073ce95b88f80f5f43a723a25f2",
    "8c1fecb83af9aecf17e943b18e3ce12937d99151cbf68dd3eb294c672c24a8ae",
    "1828ae338086c8f8fc5366a7bf86a145fae6e662e7833c597c37873c44ccf757",
    "34066647a7368b2dbf0ec1f1415e0e23ecdc8340fdb9a74d0132e529619e3fa0",
    "e6a0cf39e603716e7a01641afae9930d17225ce18c3e0ce4b9b586dfd045a32c",
    "3cb9fb9a376a84b290e464cc4d7b442c208c7e25747ca3895c6f8f1a65ab4538",
    "1a1758564c8899fa784e982fcd11e61235b17c0ab05795deac4b3706fef6511b",
    "b15b37f137afe4ebc4c252063d994ce6eb0c38644c033f0961a5bbee0c1d17fb",
    "feacc31099d96b5d5cd1421d03b95fc4ddd7014f5e9e0ffe994e10511155096e",
    "86797e5a810b1d2e9792da810d2e8bedaaffe0babf86902bef218c1c138e0c77",
    "58a835fe77843692f683a97869fbb10868dc1291e1ff7809181a3043871d5e5e",
    "fc9d5879ecfc2cbe373b0bc0cedc42b7173b3038c65a38ac26a26eb7493bda15",
    "9b30fcb4eaa40234d09779df93d4618b6583f1ff2123ba6d15ba0073a1ab51fc",
    "80bcce3bd2100fb11911e967b5888126725036191c45185754fc00ad1c3fcaef",
    "a5878955029538fc83c4b9455631897904511f5cc7b17e063adcdb92a1efa2b6",
    "2cff215af1fb4c9ad245a34d06cbd5a8bf1fc6af27f316ea1ca8192fcf7e1456",
    "e0067d9ff9a06080d196960d70b2b21d82193d8d60f8baf9a707bfd97b77383e",
    "a3d81ba1a3286ca1d2b91e18b9aa2812a9757c4f30c5b4d3607acd4384c3594d",
    "03b3c4ce11fe81b69d8b9d1864b2f4cbd1b34e2871a55381a71fe9ab7929813f",
    "d0becc705449859b7bad29a7428420be71c6771f1cdff489d689843c2e7b2123",
    "88c2fa9f316c565ae1d8b38471cf87d12faf01ec3a1b9f0a754e7ca0f5e8472a",
    "fe9bc8d43fe79d86eaee74ded066e86e99c9ec4187b60a18d7d47c2afd7cb0a7",
    "96894db96997d006f6c69fcf4462705cb22c97c32a7f03e53c36da2d828c0ec7",
    "c0a47b8e6fee1cc476e8daa3e6855b3db6be0b9db27f5a14cfdc0ce892d3c816",
    "7bd7106e3508833a2612211b6b8bd3a83b0434180d9e7064c4c9fe36582961b0",
    "5211cb9c054adab44f66bd5cc258e1c7ecc0d92d58cc30eb4f61db85be05bb7f",
    "cff22e347c080efa81804a8c193a415cfc2a1029913ee9cc7f6b22c476892be9",
    "07b0f20787b84215112bc285232ddd3879070421fc74433e4e47fb169894639d",
    "53809227040887baf8de7b00d0122a87be93b9a655d860b57b83533f392e7ece",
    "c742b90c15d66f769511719842112c3e729e43b0d070d1ba3508336bcfc22000",
    "082a8f4885578855537937cb7fd9334945976a28e3c49bad7239e2b0a0ca9c4c",
    "42bf02724cdd8f7612dcab08c3ee9f059ac14f91983d002131327c66ddd6ab58",
    "dab813f2878c4023d8f56fce6ca9df8ce1d82ea3172ba62951c0b43e3e8fd379",
    "09e21325e5c1ce0c28f9b036ee0731df241eae80cc5c6341d639f66928288077",
    "8aa7759913659152f8ed290fff2d9579355a314fc22ee99a1fd573c72fcb9705",
    "b16dfef0c6628b177286d79e0e6cf9f3dd71cd97535d1644d0aa6b2001701018",
    "403fb835eaf1ffd2d07ae820748a96bd0cce17673aca15f619bd1b1ebb9935e4",
    "c9283f78f09f74cb09701abbdd70409012610371a244ec6c1bc4ff8de798f361",
    "a893099212b4516dc06d353fc9ea58d9e924d0251dc51882e636d78146c0ba28",
    "d659791f38d74514cf894f7c7ba6dc638f252b99a3c6019070c44d067a9aa821",
    "7e35f44bd211de69761273dc8f6b25e559cb037e96e1a8ccae453e62981e6002",
    "141ca7ec169435d1ba016a47d8a6245fe46bcaf1b3be676f7ba084955012578d",
    "f5fcf3e2f91d70e070eeec501ac4b94ecd52c544be22677e61693513df013558",
    "3e1bda05379faed3d13191a88196870469a9599d89663e6c29840e7692e795ce",
    "10cbccee311ea89edd55bc6d438835308191b7611c8cf3ad2eb87f7b65a7732a",
    "454a1597ebc620325df389f63ac521d240acac722bc984aa259f501e941fdae6",
    "fad5c5be792cc4e90356b446c714519a33c4afa69e8ff584f063f491509753a5",
    "6708daba410da752d4b782012b0089a54adea26def52c51a465ce33cef0f951b",
    "8f8c42ced7be3b8881f6cc22b6ad2a48ad4752dc97a8c560efefa36b9042af38",
    "54649a63781181b7ebdedc6a483868a4f1999e0d6ddaa359b7e104ad0f652761",
    "6211f759d043c5d02dfcb2cb0f5f5fdaf36a326e3371a46c7c2d8279f039babb",
    "a708ca02076264705fa153a090a0f8fcf198a0a26af332cd584bcf364d454ed8",
    "4207d018946a3f6705c1e8f5c4cb9d70b13899ed603633e54a703134ebd71cbc",
    "8221f2f4672684a27d78777125678e25f1e486061f40c43a4bf17906fed55182",
    "b579ed92a9c26078c759519d802ee968afcf86162d532e2160951074a78491e4",
    "5ca2e98fbde58d23b426d5640fb1ea9d58c6c181dfe23a368508377ecd2f3958",
    "15d4eceb7c9c7f85e1719a3b677f36d059ec97d97794698cf91ac784d1fa4897",
    "80811a69a5cd90e6aa4125df9df154519a9de29488bf6def1f0dc970d7892762",
    "6d0d71131a0c3c648a3741ea2fada2b8a10faece4c5ec1f18d6ae91af4b221b3",
    "d17670d962fbc7402103ae6e03bf4862b280128e0dbb66f88d078791a64cbc42",
    "00c8e19cbdece3de91df960d730d516d1ab854239af4e4fb7533dc8317a86542",
    "5dfa65b0a9a02bfbec68b5a1fc4b04ccabea11c0566e979551ef10efe7a0574c",
    "298b83ebe0e21afc84cc51a09e78b447c51b5b2c06ad16c9b0aa0ded0af86162",
    "174435aeacf70863c59d71720b8b1671c293e536b4aa9081e9f55fe6fabd5636",
    "63dc8f1b3670bcc0c9014508ab551690e4ee8a605e3f47f9295cc6f5f3e2861c",
    "e57c6b9c56bce3116794aa7aef1d996fe6c961d84918462150d710e55882be8c",
    "ea05549b29262f7214a31ce4c2d8f69e0f20101a0b8356426a9541267aa16ad3",
    "43da2ed3aadea895d7ea4596f47263484abe5b86153dc4e88f0b1e5faae8c865",
    "8c04e53037061d6427b2741b09dd773a512beaa3f5454bace796812f6e17f457",
    "eecd0d72ccdde1635a92ee9074ae54a5fa1f5d2b3ab7cbc42798e33ea62e9b22",
    "51f7fc3f685debe89eb31307c3346a94043f2289795699214730e350fcab9af1",
    "9996a566f088a7e87b0d475346911aca75ad297ee293f99374b59e4d08caa1ac",
    "e1111040bc7cbde30c9e7be812cd3c82351835dd56601c3a1a3bdb9eda9a3452",
    "31d27920b41a7a25c77554552869565c466d0044454a8b779d707aa5cf38bc85",
    "b2e3784f04016bafa051dccc73cc173c7bbcd7e6d1e6d5f71f5cdf949cbd112e",
    "648c94705d9b39a88e2f50f7b5a2fabcc6580f4797cb424beac1a0bcc9b44ff7",
    "491253a808b60c23a43b92af1f30dc14387c38112ca6cbb51a6587c4bb5e0f91",
    "27fa5f2c3d4f3f2ceed5149ca610289c3477fd66fa56e64cf4b4893816b91c3a",
    "1f58dc9b5db8bd2761f9b6b17ba8f404c36c3883254ddb2d6ff59c399b77a573",
    "5d51689db289b5bf93df64e1c4be5380f652f876c22fcfa84652de86d1524b17",
    "e3f8914974911d748e3ae0f8b32a7427b5b41616c87c06f9b87b2d2151fc33ad",
    "104a71a402af6e4a43c13f6d7b427f7e51c8f14b7530534806200bb898a328e8",
    "3fda2772a8401a750521bbf89688c70be959805caaa40c4e1049f6a60b1ca3c9",
    "b930716ed435ee7a52d1040613d1fcf9e86cf7b66c2c92889817e62ea425a275",
    "39ed96a05c3dc7d4b2a4aae9bfc78c263108cceaf5c3a3d27d61745a47315577",
    "95a84e64b7a7d4851493092e0e11faf0f4085970263991758d1f427899b2de19",
    "d417a595db6841f14b82ce2cc8cc26a34ad899a843aa0536238baaf8a33e8299",
    "8fcc644cf886c6c4128d6e0888657ed301e4c289e97a2257121ab70e9cb560a7",
    "857c5315e7d7b8fffeb7585938abe183f1b84a93dc883cb469743a0a64287a1c",
    "1a663cf2607833ed73fb8db63ced4a4543d38d46fac2dfb79cd65a845e3c366b",
    "ba51b12832d574d7ce8130de765de518e7eec85538937ae4fde77623c639b248",
    "d824d435f914ed89422591d114ab592370acdeda825aae9f7a972e9914141890",
    "9e45840323d1abedaf7335c1f2a218f3ad40215728b055daabbb61c91536c27e",
    "9feb78919f3710dca0ce043015ed451fea09f0eed1634d87dbeb78aa7b8dc2a3",
    "a52de339d53afb9431a77006cc80ff45883698f848cb27e476934e9c376b12d5",
    "3fdb686b3c8fba39b97b6c738deb16062d2e9a1d0c3d36d923e20f3943f89b1c",
    "8f1892e83a216226c7e433a311301e4aeb285a4d461a995920f82a2baeeb7941",
    "0220fcace7b5620d9f01a87fd865a7693ee981ac9da5d24329532463d47e9c78",
    "8f0b5322fe73059a7838d05eca6fda8023f239e7d3b094918e4f262d2a69d196",
    "8cc564b3c6e3bb26f0788c1b91e851630107fce96ea6e63c0201665bb068528e",
    "66fa7d85b2682cf029cfe392ee32c90572225d87eb9d566f5c6ab5662cf6753d",
    "519cce7dfdf3c6a4068eb0eb76aff23634e495fbacb46b316c9e8dbf56963ad1",
    "57ca94617e517614995fa175fc53b8ce495d08f60ebe5fc773157d129abc7cab",
    "88411516694f308dc097831a35f6be4850f56d1036fc73c5126aba28a78e13c5",
    "8f76ce5e2a9ea3f5b6d2673e278c887230751fd356fffe0f4b9f2e61af41dd2d",
    "f46c74d78597f6e60eae3f10da164f18c599d6dbbca7df5d095cc992eb1123fb",
    "915b77cdb28a907db8fd529ee73e82f579804cda0c8e310f16e65b8d3d33973a",
    "5140a97a9f1d83430d894887067aca4e7fe0963fe8384fa61572d1f1aabf745a",
    "01b737ef9b1779d79a824cb8437a601513f9638bbf673b93d7b47cc9f90716ac",
    "2edc323d2650aa7928889a42009418f84c62765b9a60115f04560ebe7e36b50c",
    "84d22c264dc1fd149af0b35430da0dccb036c91df828c94cd97361ae8d194966",
    "0162cda68bc903fa9a45bdb80ec9659373ee3cfee88899da3f045f1a5ebd81bc",
    "286bd5f92c057db00d43f4e1631c5035c9751253ed6e0c8dbbbce56badf05521",
    "5e955dc19f8a1834a12926c1e57f19fa4710cea7c2177fde8eb3313f9c6e911e",
    "5f565ca8ec2421a4921fabce2309b00cee41fdb17090d67b766f98356e2f7bac",
    "30230ec19f5f66ad4bfe07218cb7ce661553bcb3487b058a33eb246199e137fb",
    "2bca7ee7d3e19f2a58864c1c9c46d071e19c13c805234121142fc41082ae57a4",
    "16632346db281bc446824086e7f79bb8d8df224151b22ca1c4551b2455a439c7",
    "f3934fb334559d7d64d4fcfce891665c441509c58e95f5675e4357f1e975488c",
    "9d6f71dc4563fff3a36dec592142e7be4e69ca7102179be6aa176c4caf18b230",
    "bbb9633a1d3e66221476d9a255c80c2f34b22890a90f18c8276847f183233520",
    "002239a9bf1a6ee069e3f3e4d2f83407fc3524f347f186d5e406a155496e30b8",
    "ddaa63b863c841dcd864357336608d0c6ad57a34f81a9f509a376c1428188b97",
    "1544357738b163bf09606374189218a4456dcf428ce607bb065dc1023c589624",
    "573be854301270e271928c3a9b8b82d556f15ee0a2fa041c20bb42d9e124ffda",
    "f85e831663ac188e9e48e177c2e83891ea347fa2296b8169d21ecc8b82cba64c",
    "38ac010bb9d9e17f469d8f0a6b02dba9352846bd4acbae68a33437adac73d6f4"
];
async function isBlockedUser(name) {
    const norm = normalizeUsername(name).toLowerCase();
    if (!norm) return false;
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(norm));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return BLOCKED_HASHES.includes(hex) || await blocklist.isBlocked(hex);
}

function buildUrls(username, type, pagination = {}, dateFilters = {}) {
    const base = [
        `limit=${LIMIT}`,
        `sort=desc`,
        `author=${encodeURIComponent(username)}`,
    ];

    if (dateFilters.subreddit) {
        base.push(`subreddit=${encodeURIComponent(dateFilters.subreddit)}`);
    }

    // NSFW is a post-only field; Arctic Shift honors over_18 server-side.
    if (type === "posts" && dateFilters.over18 != null) {
        base.push(`over_18=${dateFilters.over18}`);
    }

    if (pagination.before) {
        base.push(`before=${pagination.before}`);
    } else if (dateFilters.dateTo) {
        base.push(`before=${dateFilters.dateTo}`);
    }

    if (pagination.after) {
        base.push(`after=${pagination.after}`);
    } else if (dateFilters.dateFrom) {
        base.push(`after=${dateFilters.dateFrom}`);
    }

    const qs = base.join("&");

    // Keyword search: the param name differs per archive (and per type on
    // Arctic). Arctic only allows it alongside author/subreddit — author is
    // always present here — and rejects it for very active users; fetchBoth
    // treats that failure as a degrade to PullPush, not an Arctic outage.
    let arcticQs = qs;
    let pullpushQs = qs;
    if (dateFilters.keywords) {
        const kw = encodeURIComponent(dateFilters.keywords);
        arcticQs += type === "posts" ? `&query=${kw}` : `&body=${kw}`;
        pullpushQs += `&q=${kw}`;
    }

    return {
        arctic: type === "posts"
            ? `${ARCTIC}/api/posts/search?${arcticQs}`
            : `${ARCTIC}/api/comments/search?${arcticQs}`,
        pullpush: type === "posts"
            ? `${PULLPUSH}/reddit/search/submission/?test&${pullpushQs}`
            : `${PULLPUSH}/reddit/search/comment/?test&${pullpushQs}`,
    };
}

// ─── Helpers ───────

function timeAgo(utc) {
    const s = Math.floor(Date.now() / 1000 - utc);
    if (s < 60) return `${s}s ago`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 365) return `${d}d ago`;
    return `${Math.floor(d / 365)}y ago`;
}

function fullTimestamp(utc) {
    // Reddit created_utc is UTC seconds; rendered in the viewer's local timezone.
    return new Date(utc * 1000).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "long",
    });
}

// Relative date ("3d ago") with a fast custom tooltip showing the exact time on
// hover. Uses a scoped group (group/time) so it isn't triggered by the card's
// own group-hover, and a 75ms fade instead of the browser's slow native title.
function HoverTime({ utc }) {
    return (
        <span className="relative inline-block group/time">
            {timeAgo(utc)}
            <span className="pointer-events-none absolute top-full left-0 mt-1 z-50 whitespace-nowrap rounded border border-[#343536] bg-[#0d0d0d] px-2 py-1 text-[11px] text-[#d7dadc] opacity-0 group-hover/time:opacity-100 transition-opacity duration-75 shadow-lg shadow-black/40">
                {fullTimestamp(utc)}
            </span>
        </span>
    );
}

// Wraps a clickable image and shows a hint that follows the cursor. Uses a
// fixed-position tooltip so it appears instantly at the pointer and isn't
// clipped by the card's overflow-hidden.
function HoverImageHint({ hint, className = "", children }) {
    const [pos, setPos] = useState(null);
    const track = (e) => setPos({ x: e.clientX, y: e.clientY });
    let style;
    if (pos) {
        const vw = window.innerWidth || document.documentElement.clientWidth || 0;
        // Keep the tooltip on-screen near the right edge; fall back to a plain
        // offset if the viewport width isn't available.
        const left = vw ? Math.min(pos.x + 14, vw - 180) : pos.x + 14;
        style = { left, top: pos.y + 14 };
    }
    return (
        <div className={className} onMouseEnter={track} onMouseMove={track} onMouseLeave={() => setPos(null)}>
            {children}
            {pos && (
                <span
                    className="pointer-events-none fixed z-[100] whitespace-nowrap rounded border border-[#343536] bg-[#0d0d0d] px-2 py-1 text-[11px] text-[#d7dadc] shadow-lg shadow-black/40"
                    style={style}
                >
                    {hint}
                </span>
            )}
        </div>
    );
}

function fmtNum(n) {
    if (n == null) return "0";
    if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return String(n);
}

function fmtBig(n) {
    if (n == null) return null;
    if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(1)}m`;
    if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return String(n);
}

function getPostThumbnail(post) {
    try {
        if (post.preview?.images?.length) {
            const src = post.preview.images[0].source?.url;
            if (src) return src.replace(/&amp;/g, "&");
        }
    } catch { /* ignore */ }
    try {
        if (post.media_metadata) {
            const first = Object.values(post.media_metadata)[0];
            if (first?.s?.u) return first.s.u.replace(/&amp;/g, "&");
        }
    } catch { /* ignore */ }
    const imageExts = ["jpg", "jpeg", "png", "gif"];
    if (post.url && imageExts.includes(post.url.split(".").pop()?.toLowerCase()))
        return post.url;
    return null;
}

function getCommentImage(comment) {
    try {
        if (comment.media_metadata) {
            const first = Object.values(comment.media_metadata)[0];
            if (first?.s?.u) return first.s.u.replace(/&amp;/g, "&");
        }
    } catch { /* ignore */ }
    return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retries with exponential backoff (see fetchWithBackoff), but only for
// failures that can plausibly clear on their own: 429 rate limits, 5xx, and
// network errors. Deterministic 4xx (404s, Arctic's 422 keyword rejection for
// very active users) fail fast so fetchBoth can degrade to PullPush
// immediately instead of stalling behind doomed retries.
async function safeFetch(url, { retry = true, onRetry, signal, retries, retryStatuses, maxRetryAfterMs } = {}) {
    const res = await fetchWithBackoff(url, {
        init: { headers: { Accept: "application/json" }, signal },
        retries: retry ? retries : 0,
        retryStatuses,
        maxRetryAfterMs,
// failures that can plausibly clear on their own: 429 rate limits, 5xx,
// Arctic's 422 "Timeout" under load, and network errors. Other 4xx (404s,
// Arctic's 422 keyword rejection for very active users) fail fast so
// fetchBoth can degrade to PullPush instead of stalling behind doomed retries.
async function safeFetch(url, { retry = true, onRetry, retryArcticTimeout } = {}) {
    const res = await fetchWithBackoff(url, {
        init: { headers: { Accept: "application/json" } },
        retries: retry ? undefined : 0,
        retryArcticTimeout,
        onRetry,
    });
    if (!res) return { data: [], ok: false };
    try {
        const json = await res.json();
        return Array.isArray(json?.data) ? { data: json.data, ok: true } : { data: [], ok: false };
    } catch {
        return { data: [], ok: false };
    }
}

async function fetchTimeSeries(key, { precision = "hour", hours = 24 } = {}) {
    const before = Date.now();
    const after = before - hours * 60 * 60 * 1000;

    const url =
        `${ARCTIC}/api/time_series` +
        `?key=${encodeURIComponent(key)}` +
        `&precision=${encodeURIComponent(precision)}` +
        `&after=${after}` +
        `&before=${before}`;

    const { data } = await safeFetch(url);
    return data.map((p) => ({
        date: new Date(p.date * 1000),
        value: p.value,
    }));
}

function formatChartTick(date, precision, spanHours = 24) {
    if (spanHours >= 24 * 3) {
        return date.toLocaleDateString([], { weekday: "short" });
    }
    if (precision === "minute" || precision === "hour") {
        return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function buildLinePath(points, width, height, padding) {
    if (!points.length) return "";

    const innerWidth = width - padding.left - padding.right;
    const innerHeight = height - padding.top - padding.bottom;

    const minX = points[0].date.getTime();
    const maxX = points[points.length - 1].date.getTime();
    const maxY = Math.max(...points.map((p) => p.value), 1);

    return points.map((p, i) => {
        const x =
            padding.left +
            ((p.date.getTime() - minX) / Math.max(maxX - minX, 1)) * innerWidth;
        const y =
            height -
            padding.bottom -
            (p.value / maxY) * innerHeight;
        return `${i === 0 ? "M" : "L"} ${x} ${y}`;
    }).join(" ");
}

function mergeSeries(leftSeries, rightSeries, leftKey = "left", rightKey = "right") {
    const byTs = new Map();

    for (const point of leftSeries) {
        const ts = point.date.getTime();
        byTs.set(ts, { date: point.date, [leftKey]: point.value, [rightKey]: 0 });
    }

    for (const point of rightSeries) {
        const ts = point.date.getTime();
        const existing = byTs.get(ts);
        if (existing) {
            existing[rightKey] = point.value;
        } else {
            byTs.set(ts, { date: point.date, [leftKey]: 0, [rightKey]: point.value });
        }
    }

    return Array.from(byTs.values()).sort((a, b) => a.date - b.date);
}

function ratioSeries(numeratorSeries, denominatorSeries) {
    const denominatorMap = new Map(
        denominatorSeries.map((point) => [point.date.getTime(), point.value])
    );

    return numeratorSeries
        .map((point) => {
            const denominator = denominatorMap.get(point.date.getTime());
            if (!denominator) return null;
            return { date: point.date, value: point.value / denominator };
        })
        .filter(Boolean);
}

// Resolves with the page as soon as Arctic answers. `rest`, when set, resolves
// with PullPush merged in; see arcticFirst.
async function fetchBoth(username, type, pagination = {}, dateFilters = {}, { onRetry } = {}) {
    // Recheck on pagination too; a removal may have been approved since search.
    if (await isBlockedUser(username)) return { items: [], count: 0, bounds: null, sources: [], arcticDown: false, rest: null };
    // Read now, from the same response as the check above, so a slow PullPush merge costs no second read.
    const visible = await hiddenItemFilter(type);
    const { arctic, pullpush } = buildUrls(username, type, pagination, dateFilters);
    // A keyword search Arctic refuses for a very active user is not retried;
    // it degrades to PullPush.
    const arcticRequest = safeFetch(arctic, { onRetry, retryArcticTimeout: !dateFilters.keywords });
    const pullpushRequest = safeFetch(pullpush, { onRetry });
    const { rest, ...page } = await arcticFirst(arcticRequest, pullpushRequest, (arcticRes, pullpushRes) =>
        mergeArchives(type, dateFilters, arcticRes, pullpushRes));
    return {
        ...await hidePageItems(page, visible),
        rest: rest && rest.then((merged) => hidePageItems(merged, visible)),
    };
}

function mergeArchives(type, dateFilters, arcticRes, pullpushRes) {
    const seen = new Set();
    const merged = [];
    const sources = [];

    if (arcticRes.ok && arcticRes.data.length > 0) sources.push("Arctic Shift");
    if (pullpushRes.ok && pullpushRes.data.length > 0) sources.push("PullPush");

    [...arcticRes.data, ...pullpushRes.data].forEach((item) => {
        if (item.id && !seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
        }
    });

    // PullPush ignores the over_18 param, so filter NSFW client-side (posts only;
    // comments have no over_18 field). Arctic results already match — harmless here.
    let result = merged;
    if (type === "posts" && dateFilters.over18 != null) {
        result = result.filter((p) => p.over_18 === dateFilters.over18);
    }

    // "Deleted only": keep just removed/deleted items. Client-side only —
    // neither archive can filter on status server-side.
    if (dateFilters.deletedOnly) {
        result = result.filter((item) => {
            const s = getStatus(item, type);
            return s.removed || s.deleted;
        });
    }

    result.sort((a, b) => b.created_utc - a.created_utc);
    // A failed keyword search on Arctic (rejected for very active users) is
    // not an outage — degrade to PullPush-only instead of the maintenance screen.
    return { items: result, sources, arcticDown: !arcticRes.ok && !dateFilters.keywords };
}

// ─── Icons ────────────────────────────────────────────────────────────────────

const IconSearch = () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
    </svg>
);

const IconArrowUp = () => (
    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
        <path d="M10 3l7 7H3l7-7z" />
    </svg>
);

const IconComment = () => (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M8 10h.01M12 10h.01M16 10h.01M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2v10z" />
    </svg>
);

const IconExternal = () => (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
);

const IconSpinner = () => (
    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
);

const IconChevronLeft = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
    </svg>
);

const IconCalendar = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <rect x="3" y="5" width="18" height="16" rx="2" strokeWidth={2} />
        <path strokeLinecap="round" strokeWidth={2} d="M16 3v4M8 3v4M3 11h18" />
    </svg>
);

const IconChevronRight = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
);

// ─── Anime Face SVG ───────────────────────────────────────────────────────────

const AnimeFace = () => (
    <svg className="anime-face-svg" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="22" cy="22" r="19" fill="white" opacity="0.97"/>
        <g className="face-eye-l">
            <ellipse cx="15" cy="20" rx="4" ry="4.5" fill="#1a1a2e"/>
            <ellipse cx="15" cy="20" rx="3" ry="3.5" fill="#3a3a6e"/>
            <circle cx="16.5" cy="18.2" r="1.2" fill="white"/>
            <circle cx="14" cy="21.5" r="0.5" fill="white" opacity="0.6"/>
        </g>
        <g className="face-eye-r">
            <ellipse cx="29" cy="20" rx="4" ry="4.5" fill="#1a1a2e"/>
            <ellipse cx="29" cy="20" rx="3" ry="3.5" fill="#3a3a6e"/>
            <circle cx="30.5" cy="18.2" r="1.2" fill="white"/>
            <circle cx="28" cy="21.5" r="0.5" fill="white" opacity="0.6"/>
        </g>
        <ellipse className="face-blush" cx="10" cy="26" rx="4.5" ry="2.2" fill="#fe5301" opacity="0.45"/>
        <ellipse className="face-blush" cx="34" cy="26" rx="4.5" ry="2.2" fill="#fe5301" opacity="0.45"/>
        <path d="M17 28 Q22 33 27 28" stroke="#1a1a2e" strokeWidth="1.8" strokeLinecap="round" fill="none"/>
        <ellipse cx="28" cy="12" rx="3" ry="1.5" fill="white" opacity="0.35" transform="rotate(-30 28 12)"/>
    </svg>
);

// ─── Back Arrow overlay ───────────────────────────────────────────────────────
// Sits over the logo once a search is on screen, signalling that clicking the
// logo goes back. Drawn as a circled left-arrow. Same positioning
// trick as AnimeFace, and it fades out on hover so the two overlays never
// fight for the same 40px.

// IconChevronLeft from codex-team/icons (MIT), with the viewBox padded from its
// native 0 0 24 24 out to 30 units so the mark occupies ~40% of the box. That
// lets the <svg> be laid out at exactly 40x40 over the logo — integer edges that
// survive browser zoom — instead of being sized down and re-centred with a
// fractional translate.
//
// The padding is deliberately uneven on both axes. On y it corrects for the
// chevron's inked centre being 12.5 rather than the native 12. On x it also
// carries a nudge: minX of -2.4 (rather than the -3 that would centre it) shifts
// the mark 0.6 units, or 0.8px, to the left. Nudging here rather than with CSS
// `left` keeps the <svg> box itself on integer pixel edges.

const BackArrow = () => (
    <svg className="back-arrow-svg" viewBox="-2.4 -2.5 30 30" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        {/* Stroked chevron. Deliberately no strokeLinejoin: the apex rounding is
            baked into the path as a short curve, so adding one would round it
            twice. Only the free ends need strokeLinecap. */}
        <path
            d="M14.5 17.5L9.64142 12.6414C9.56331 12.5633 9.56331 12.4367 9.64142 12.3586L14.5 7.5"
            stroke="#fff" strokeWidth="2" strokeLinecap="round"
        />
    </svg>
);

// ─── Error Boundary ───────────────────────────────────────────────────────────
// Wraps each result card so one malformed archive record (e.g. a comment with a
// numeric parent_id) can't crash the whole page — it renders a fallback instead.

class CardBoundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch() { /* swallow — bad record, nothing to recover */ }
    render() {
        if (this.state.failed) {
            return (
                <div className="bg-[#1a1a1b] border border-[#343536] rounded px-3 py-2.5 text-[12px] text-[#818384] italic">
                    This item couldn't be displayed.
                </div>
            );
        }
        return this.props.children;
    }
}

// ─── Status badges ────────────────────────────────────────────────────────────
// The reason people use an archive: seeing at a glance whether content was
// removed by a moderator vs deleted by its author, plus NSFW / distinguished
// (admin, mod) markers. Drives both the badge row and the card's border tint.

function getStatus(item, type) {
    const text = type === "posts" ? item.selftext : item.body;
    return {
        removed: text === "[removed]" || (type === "posts" && !!item.removed_by_category),
        deleted: text === "[deleted]" || item.author === "[deleted]",
    };
}

// Border color for a card, tinted red when mod-removed and amber when
// author-deleted so scanning a long list surfaces the interesting rows.
function statusBorderBase({ removed, deleted }) {
    if (removed) return "border-[#4a2626]";
    if (deleted) return "border-[#41371f]";
    return "border-[#343536]";
}
function statusBorderHover({ removed, deleted }) {
    if (removed) return "hover:border-[#6e3838]";
    if (deleted) return "hover:border-[#5f4f28]";
    return "hover:border-[#818384]";
}
function statusBorder(status) {
    return `${statusBorderBase(status)} ${statusBorderHover(status)}`;
}

const BADGE = "inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide leading-none";

function StatusBadges({ item, type }) {
    const { removed, deleted } = getStatus(item, type);
    const dist = item.distinguished;
    if (!removed && !deleted && !item.over_18 && !item.spoiler && dist !== "admin" && dist !== "moderator") {
        return null;
    }
    return (
        <>
            {removed && <span className={`${BADGE} bg-[#3a1a1a] text-[#f4776b] border border-[#5a2626]`}>Removed</span>}
            {deleted && <span className={`${BADGE} bg-[#2c2620] text-[#d6a35c] border border-[#4a3d29]`}>Deleted</span>}
            {item.over_18 && <span className={`${BADGE} bg-[#3a1420] text-[#ff5c8a] border border-[#5a2038]`}>NSFW</span>}
            {item.spoiler && <span className={`${BADGE} bg-[#272729] text-[#a8a8a9] border border-[#3a3a3b]`}>Spoiler</span>}
            {dist === "admin" && <span className={`${BADGE} bg-[#3a1400] text-[#ff6a33] border border-[#5a2810]`}>Admin</span>}
            {dist === "moderator" && <span className={`${BADGE} bg-[#12312f] text-[#4fbdba] border border-[#1d4d4a]`}>Mod</span>}
        </>
    );
}

// ─── Post Card ────────────────────────────────────────────────────────────────

function PostCard({ post, embedded = false }) {
    const [bodyOpen, setBodyOpen]               = useState(false);
    const [comments, setComments]               = useState(null); // null = not fetched
    const [commentsOpen, setCommentsOpen]       = useState(false);
    const [commentsLoading, setCommentsLoading] = useState(false);
    const [moreCommentsCount, setMoreComments]  = useState(null);

    const thumb   = getPostThumbnail(post);
    const postUrl = `${REDDIT_BASE}${post.permalink}`;
    const hasBody = post.selftext && post.selftext !== "[deleted]" && post.selftext !== "[removed]";
    const status  = getStatus(post, "posts");

    async function handleLoadComments() {
        if (commentsLoading) return;
        setCommentsLoading(true);
        const [{ data }, visible] = await Promise.all([
            safeFetch(`${ARCTIC}/api/comments/tree?link_id=t3_${post.id}&limit=25`),
            hiddenItemFilter("comments"),
        ]);
        const list = [];
        let more = null;
        for (const item of data) {
            if (item.kind === "t1")        list.push(item.data);
            else if (item.kind === "more") more = item.data?.count ?? null;
        }
        setComments(await visible(list));
        setMoreComments(more);
        setCommentsOpen(true);
        setCommentsLoading(false);
    }

    // First click fetches and opens. Every click after that just toggles
    // visibility — the tree is already in state, so re-opening costs no request.
    function handleToggleComments() {
        if (commentsLoading) return;
        if (comments === null) { handleLoadComments(); return; }
        setCommentsOpen((open) => !open);
    }

    // The header shows these, and an open body repeats them with a second toggle below it.
    const actions = (
        <>
            <button
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleToggleComments(); }}
                disabled={commentsLoading}
                aria-expanded={embedded ? undefined : commentsOpen}
                className="flex items-center gap-1 hover:text-[#fe5301] transition-colors disabled:opacity-50 cursor-pointer"
            >
                <IconComment />{embedded ? "" : (commentsOpen ? "hide " : "show ")}{fmtNum(post.num_comments)} comments
            </button>
            <a
                href={postUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1 hover:text-[#fe5301] transition-colors"
            >
                <IconExternal />open in reddit
            </a>
            {post.domain && !post.is_self && (
                <span className="flex items-center gap-1 text-[#4fbdba] truncate max-w-[200px]">
                <IconExternal /><span className="truncate">{post.domain}</span>
            </span>
            )}
        </>
    );
    const bodyToggle = (
        <button
            aria-label={bodyOpen ? "Hide post body" : "Show post body"}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setBodyOpen(o => !o); }}
            className="flex items-center gap-1 ml-auto text-[#818384] hover:text-[#fe5301] transition-colors"
        >
            <svg aria-hidden="true" className={`w-3 h-3 transition-transform duration-200 ${bodyOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
            {bodyOpen ? "hide body" : "show body"}
        </button>
    );

    return (
        <>
            <div className={`bg-[#1a1a1b] border ${statusBorder(status)} rounded overflow-hidden transition-all duration-150 hover:shadow-lg group`}>
                <div
                    role={hasBody ? "button" : undefined}
                    tabIndex={hasBody ? 0 : undefined}
                    aria-label={hasBody ? (bodyOpen ? "Hide post body" : "Show post body") : undefined}
                    onClick={hasBody ? () => setBodyOpen(o => !o) : undefined}
                    onKeyDown={hasBody ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setBodyOpen(o => !o); } } : undefined}
                    className={`block ${hasBody ? "cursor-pointer" : ""}`}
                >
                    <div className="flex">
                        <div className="flex flex-col items-center justify-start gap-1 px-2.5 py-3 bg-[#161617] min-w-[44px]">
                            <IconArrowUp />
                            <span className="text-[11px] font-bold text-[#d7dadc] leading-none">{fmtNum(post.score)}</span>
                        </div>
                        <div className="flex-1 p-3 min-w-0">
                            <div className="flex gap-3">
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5 text-[11px] text-[#818384] mb-1.5 flex-wrap">
                                        <span className="font-medium text-[#d7dadc]">{post.subreddit_name_prefixed}</span>
                                        <span>·</span>
                                        <HoverTime utc={post.created_utc} />
                                        <StatusBadges item={post} type="posts" />
                                        {post.link_flair_text && (
                                            <>
                                                <span>·</span>
                                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-[#272729] text-[#d7dadc] border border-[#343536]">
                                                {post.link_flair_text}
                                            </span>
                                            </>
                                        )}
                                    </div>
                                    <p className="text-sm font-medium text-[#d7dadc] leading-snug mb-1.5 group-hover:text-white transition-colors break-words">
                                        {post.title}
                                    </p>
                                    <div className="flex items-center gap-3 text-[11px] text-[#818384]">
                                        {actions}
                                        {hasBody && !thumb && bodyToggle}
                                    </div>
                                </div>
                                {thumb && (
                                    <HoverImageHint hint="Open image in new tab" className="flex-shrink-0 self-start">
                                        <div
                                            role="button"
                                            tabIndex={0}
                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.open(thumb, "_blank", "noopener,noreferrer"); }}
                                            className="w-[70px] h-[52px] rounded overflow-hidden bg-[#272729] cursor-zoom-in">
                                            <img src={thumb} alt="" width="70" height="52" className="w-full h-full object-cover" loading="lazy"
                                                 onError={(e) => { e.target.style.display = "none"; }} />
                                        </div>
                                    </HoverImageHint>
                                )}
                            </div>
                            {hasBody && thumb && (
                                <div className="flex items-center mt-2 text-[11px] text-[#818384]">
                                    {bodyToggle}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {hasBody && bodyOpen && (
                    <div className="border-t border-[#272729] px-4 pt-3 pb-3 ml-[44px]">
                        <p className="text-[12px] text-[#d7dadc] leading-relaxed whitespace-pre-wrap break-words">
                            {post.selftext}
                        </p>
                        <div className="flex items-center gap-3 mt-3 text-[11px] text-[#818384]">{actions}{bodyToggle}</div>
                    </div>
                )}

                {/* ── Loaded comments — merged inside the post card ── */}
                {!embedded && (commentsLoading || (comments !== null && commentsOpen)) && (
                    <div className="border-t border-[#272729]">
                        {commentsLoading ? (
                            <div className="flex items-center gap-2 px-3 py-3 text-[#818384]">
                                <IconSpinner />
                                <span className="text-[11px]">Loading comments…</span>
                            </div>
                        ) : comments.length === 0 ? (
                            <p className="text-[11px] text-[#818384] italic px-3 py-2">No archived comments found.</p>
                        ) : (
                            <div className="flex flex-col gap-0">
                                <div className="px-3 py-1.5 text-[11px] text-[#818384]">
                                    {comments.length} comment{comments.length !== 1 ? "s" : ""} loaded
                                    {moreCommentsCount > 0 ? ` · +${moreCommentsCount} more not shown` : ""}
                                </div>
                                <div className="flex flex-col gap-2 px-3 pb-3">
                                    {comments.map(c => (
                                        <CommentCard key={c.id} comment={c} skipPostLoad={true} />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </>
    );
}

// ─── Parent Chain ─────────────────────────────────────────────────────────────
// Recursively loads and displays parent comments above the main comment.
// Each level shows a "load parent comment" button; once fetched, that parent's
// own parent chain is rendered above it (same pattern as the reference site).

function ParentChain({ parentId }) {
    const [comment, setComment] = useState(null);
    const [loading, setLoading] = useState(false);

    if (typeof parentId !== "string" || !parentId.startsWith("t1_")) return null;

    async function handleLoad() {
        if (loading || comment) return;
        setLoading(true);
        const [{ data }, visible] = await Promise.all([
            safeFetch(`${ARCTIC}/api/comments/ids?ids=${parentId}`),
            hiddenItemFilter("comments"),
        ]);
        // A hidden parent looks like one the archive does not have.
        const [parent] = await visible(data);
        if (parent) setComment(parent);
        setLoading(false);
    }

    return (
        <div className="border-b border-[#272729]">
            {/* Recurse: if this parent also has a parent comment, show its chain above */}
            {comment && <ParentChain parentId={comment.parent_id} />}

            {comment ? (
                /* Loaded parent — rendered as a dimmed summary row */
                <div className="flex opacity-80">
                    <div className="w-5 bg-[#161617] flex-shrink-0" />
                    <div className="flex flex-col items-center justify-start gap-1 px-2.5 py-2.5 bg-[#161617] min-w-[44px]">
                        <IconArrowUp />
                        <span className="text-[11px] font-bold text-[#d7dadc] leading-none">{fmtNum(comment.score)}</span>
                    </div>
                    <div className="flex-1 px-3 py-2.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#818384] mb-1 flex-wrap">
                            <a href={`${REDDIT_BASE}/r/${comment.subreddit}`} target="_blank" rel="noopener noreferrer"
                               className="font-medium text-[#d7dadc] hover:underline">
                                {comment.subreddit_name_prefixed || `r/${comment.subreddit}`}
                            </a>
                            <span>by</span>
                            <a href={`${REDDIT_BASE}/u/${comment.author}`} target="_blank" rel="noopener noreferrer"
                               className="text-[#d7dadc] hover:underline">
                                u/{comment.author}
                            </a>
                            <span>·</span>
                            <HoverTime utc={comment.created_utc} />
                        </div>
                        <p className="text-sm text-[#818384] leading-relaxed line-clamp-3 whitespace-pre-wrap break-words">
                            {comment.body || "(no content)"}
                        </p>
                    </div>
                </div>
            ) : (
                /* Not yet loaded — show button */
                <div className="px-3 py-1.5">
                    <button
                        onClick={handleLoad}
                        disabled={loading}
                        className="flex items-center gap-1 text-[11px] text-[#818384] hover:text-[#d7dadc] hover:bg-[#272729] rounded px-2 py-0.5 transition-all disabled:opacity-50"
                    >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                        </svg>
                        {loading ? "loading…" : "load parent comment"}
                    </button>
                </div>
            )}
        </div>
    );
}

// ─── Comment Card ─────────────────────────────────────────────────────────────

function CommentCard({ comment, isNested = false, skipPostLoad = false }) {
    const [collapsed, setCollapsed]           = useState(false);
    const [lineHovered, setLineHovered]       = useState(false);
    const [post, setPost]                     = useState(null);
    const [replies, setReplies]               = useState(null); // null = not yet fetched
    const [repliesLoading, setRepliesLoading] = useState(false);
    const [moreCount, setMoreCount]           = useState(null);

    const threadId  = typeof comment.link_id === "string" ? comment.link_id.replace(/^t3_/, "") : undefined;
    const url       = `${REDDIT_BASE}${comment.permalink}`;
    const threadUrl = threadId ? `${REDDIT_BASE}/comments/${threadId}` : url;
    const img       = getCommentImage(comment);
    const status    = getStatus(comment, "comments");

    useEffect(() => {
        if (!threadId || isNested || skipPostLoad) return;
        let cancelled = false;
        Promise.all([lookupPost(threadId), hiddenItemFilter("posts")])
            .then(([found, visible]) => (found ? visible([found]) : []))
            .then(([shown]) => { if (!cancelled && shown) setPost(shown); });
        return () => { cancelled = true; };
    }, [threadId, isNested, skipPostLoad]);

    async function handleLoadReplies() {
        if (!comment.link_id || repliesLoading) return;
        setRepliesLoading(true);
        const [{ data }, visible] = await Promise.all([
            safeFetch(`${ARCTIC}/api/comments/tree?link_id=${comment.link_id}&parent_id=t1_${comment.id}&limit=25`),
            hiddenItemFilter("comments"),
        ]);
        // The response contains the parent comment at the top level;
        // its direct children are nested in replies.data.children
        const parentItem = data.find(item => item.kind === "t1" && item.data?.id === comment.id);
        const childObjs  = parentItem?.data?.replies?.data?.children || [];
        const children   = [];
        let more = null;
        for (const c of childObjs) {
            if (c.kind === "t1")        children.push(c.data);
            else if (c.kind === "more") more = c.data?.count ?? null;
        }
        setReplies(await visible(children));
        setMoreCount(more);
        setRepliesLoading(false);
    }

    return (
        <div className={`bg-[#1a1a1b] border ${statusBorderBase(status)} rounded overflow-hidden transition-all duration-150 ${!isNested ? `${statusBorderHover(status)} hover:shadow-lg` : ""}`}>

            {/* ── Parent post shown after auto-loading ── */}
            {post && (
                <div className="border-b border-[#343536]">
                    <PostCard post={post} embedded={true} />
                </div>
            )}

            {/* ── Parent comment chain (top-level cards only) ── */}
            {!isNested && (
                <ParentChain parentId={comment.parent_id} />
            )}

            {/* ── Comment row ── */}
            <div className="flex">
                {/* Collapse line */}
                <button
                    aria-label={collapsed ? "Expand comment" : "Collapse comment"}
                    onClick={() => setCollapsed(o => !o)}
                    onMouseEnter={() => setLineHovered(true)}
                    onMouseLeave={() => setLineHovered(false)}
                    className="relative flex-shrink-0 w-5 bg-[#161617] transition-colors"
                >
                    <span
                        className="absolute left-1/2 top-2 w-0.5 -translate-x-1/2 rounded-full transition-all duration-150"
                        style={{ background: collapsed ? "#fe5301" : lineHovered ? "#818384" : "#343536", bottom: collapsed ? 8 : 0 }}
                    />
                </button>

                {/* Score */}
                <div className="flex flex-col items-center justify-start gap-1 px-2.5 py-3 bg-[#161617] min-w-[44px]">
                    <IconArrowUp />
                    <span className="text-[11px] font-bold text-[#d7dadc] leading-none">{fmtNum(comment.score)}</span>
                </div>

                {/* Content */}
                <div className="flex-1 p-3 min-w-0">
                    {/* Header — always visible */}
                    <div className="flex items-center gap-1.5 text-[11px] text-[#818384] mb-1.5 flex-wrap">
                        <a href={`${REDDIT_BASE}/r/${comment.subreddit}`} target="_blank" rel="noopener noreferrer"
                           className="font-medium text-[#d7dadc] hover:underline">
                            {comment.subreddit_name_prefixed || `r/${comment.subreddit}`}
                        </a>
                        <span>by</span>
                        <a href={`${REDDIT_BASE}/u/${comment.author}`} target="_blank" rel="noopener noreferrer"
                           className="text-[#d7dadc] hover:underline">
                            u/{comment.author}
                        </a>
                        <span>·</span>
                        <HoverTime utc={comment.created_utc} />
                        <StatusBadges item={comment} type="comments" />
                        <span>·</span>
                        <a href={threadUrl} target="_blank" rel="noopener noreferrer"
                           className="text-[#4fbdba] hover:underline flex items-center gap-0.5">
                            view thread <IconExternal />
                        </a>
                        <span>·</span>
                        <a href={url} target="_blank" rel="noopener noreferrer"
                           className="text-[#4fbdba] hover:underline flex items-center gap-0.5">
                            view comment <IconExternal />
                        </a>
                    </div>

                    {/* Body — hidden when collapsed */}
                    {!collapsed && (
                        <>
                            {status.removed || status.deleted ? (
                                <p className="text-sm text-[#6f7071] italic leading-relaxed">
                                    {status.removed
                                        ? "This comment was removed by a moderator — the archive captured no text."
                                        : "This comment was deleted by its author — the archive captured no text."}
                                </p>
                            ) : (
                                <p className="text-sm text-[#d7dadc] leading-relaxed whitespace-pre-wrap break-words">
                                    {comment.body || "(no content)"}
                                </p>
                            )}
                            {img && (
                                <HoverImageHint hint="Open image in new tab" className="inline-block mt-2">
                                    <a href={img} target="_blank" rel="noopener noreferrer"
                                       className="block w-24 h-16 rounded overflow-hidden bg-[#272729] cursor-zoom-in">
                                        <img src={img} alt="" width="96" height="64" className="w-full h-full object-cover" loading="lazy"
                                             onError={(e) => { e.target.style.display = "none"; }} />
                                    </a>
                                </HoverImageHint>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* ── Replies section ── */}
            {!collapsed && (
                <>
                    {/* + / - button with curved connector — shown before replies load */}
                    {!replies && (
                        <div className="flex items-center py-1.5" style={{ paddingLeft: 9 }}>
                            {/* SVG curve — clickable, glows on hover, collapses comment */}
                            <button
                                aria-label="Collapse comment"
                                onClick={() => setCollapsed(true)}
                                onMouseEnter={() => setLineHovered(true)}
                                onMouseLeave={() => setLineHovered(false)}
                                className="flex-shrink-0 -mt-[14px] bg-transparent border-0 p-0 cursor-pointer"
                            >
                                <svg width="20" height="32" viewBox="0 0 20 32" fill="none">
                                    <path d="M 1 0 L 1 17 Q 1 24 8 24 L 20 24"
                                          stroke={lineHovered ? "#818384" : "#343536"} strokeWidth="1.5" strokeLinecap="round" fill="none"
                                          style={{ transition: "stroke 150ms" }} />
                                </svg>
                            </button>
                            {/* ⊕ circle button */}
                            <button
                                onClick={handleLoadReplies}
                                disabled={repliesLoading}
                                aria-label="Load replies"
                                className="w-[18px] h-[18px] rounded-full border-2 border-[#4a4a4b] bg-[#1a1a1b] flex items-center justify-center text-[#818384] hover:border-[#fe5301] hover:text-[#fe5301] transition-all disabled:opacity-40 flex-shrink-0 -ml-[1px]"
                            >
                                {repliesLoading
                                    ? <span className="text-[9px] leading-none">…</span>
                                    : <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor">
                                        <rect x="3.25" y="0" width="1.5" height="8" rx="0.75"/>
                                        <rect x="0" y="3.25" width="8" height="1.5" rx="0.75"/>
                                    </svg>
                                }
                            </button>
                        </div>
                    )}

                    {/* Loaded replies — SVG curve connector into each reply */}
                    {replies && (
                        <div className="flex" style={{ paddingLeft: 9 }}>
                            {/* Single vertical line connecting down from parent collapse line */}
                            <div className="flex-shrink-0 w-5 relative" style={{ marginTop: -14 }}>
                                <div className="absolute" style={{ left: 0, top: 0, bottom: 0, width: "1.5px", background: "#343536" }} />
                            </div>
                            {/* Replies column */}
                            <div className="flex-1 min-w-0">
                                {replies.length > 0 ? (
                                    <div className="flex flex-col gap-1.5 py-1.5 pr-2">
                                        {replies.map(reply => (
                                            <div key={reply.id} className="flex items-start">
                                                {/* Short horizontal branch off the vertical line */}
                                                <svg width="12" height="44" viewBox="0 0 12 44" fill="none"
                                                     className="flex-shrink-0 self-start" style={{ marginTop: 19, marginLeft: -20, color: "#343536" }}>
                                                    <path d="M 1 0 Q 1 7 8 7 L 12 7"
                                                          stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
                                                </svg>
                                                <div className="flex-1 min-w-0">
                                                    <CommentCard comment={reply} isNested={true} />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex items-center py-2">
                                        <svg width="12" height="14" viewBox="0 0 12 14" fill="none"
                                             className="flex-shrink-0" style={{ marginLeft: -20, color: "#343536" }}>
                                            <path d="M 1 0 Q 1 7 8 7 L 12 7"
                                                  stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
                                        </svg>
                                        <p className="text-[11px] text-[#818384] italic">No archived replies found.</p>
                                    </div>
                                )}
                                {moreCount > 0 && (
                                    <p className="text-[11px] text-[#818384] pl-1 pb-2">+{moreCount} more {moreCount === 1 ? "reply" : "replies"} not shown</p>
                                )}
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

// ─── User Summary ─────────────────────────────────────────────────────────────
// Archive-wide stats for the searched account (totals, karma, first activity)
// from Arctic Shift. Renders nothing until data arrives and hides entirely on
// error/rate-limit — the search results never depend on it.

function UserSummary({ query }) {
    const [meta, setMeta] = useState(null);

    useEffect(() => {
        if (!query) return;
        let cancelled = false;

        // No retry: this badge row is decorative and hides on failure anyway.
        safeFetch(`${ARCTIC}/api/users/search?author=${encodeURIComponent(query)}&limit=1`, { retry: false })
            .then((userRes) => {
                if (cancelled) return;
                const m = userRes.data?.[0]?._meta;
                if (m) setMeta(m);
            });

        return () => { cancelled = true; };
    }, [query]);

    if (!meta) return null;

    const firstSeenTs = Math.min(...[meta.earliest_post_at, meta.earliest_comment_at].filter(Boolean));
    const firstSeen = Number.isFinite(firstSeenTs)
        ? new Date(firstSeenTs * 1000).toLocaleDateString([], { month: "short", year: "numeric" })
        : null;

    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-4 px-3 py-2 bg-[#1a1a1b] border border-[#343536] rounded text-[11px] text-[#818384]">
            <span><span className="text-[#d7dadc] font-medium">{fmtBig(meta.num_posts)}</span> archived posts</span>
            <span><span className="text-[#d7dadc] font-medium">{fmtBig(meta.num_comments)}</span> comments</span>
            {meta.total_karma != null && (
                <span><span className="text-[#d7dadc] font-medium">{fmtBig(meta.total_karma)}</span> karma</span>
            )}
            {firstSeen && (
                <span>active since <span className="text-[#d7dadc] font-medium">{firstSeen}</span></span>
            )}
        </div>
    );
}

// ─── Empty / Error ────────────────────────────────────────────────────────────

// The secondary line is deliberately generic and is shown for EVERY empty
// result, not just blocked accounts. Naming removal requests as one possible
// cause keeps the page honest, while listing it alongside the ordinary causes
// keeps the two indistinguishable — a message shown only to blocked accounts
// would defeat runDecoySearch and disclose that the person asked to be removed.
function EmptyState({ tab, hasFilters, query, onSwitchTab, onClearFilters }) {
    const otherTab = tab === "posts" ? "comments" : "posts";
    return (
        <div className="text-center py-16 text-[#818384]">
            <p className="text-sm mb-2">No {tab} found for this user.</p>
            <p className="text-[12px] text-[#5a5a5b] mb-4 max-w-md mx-auto leading-relaxed">
                Their history may not be fully indexed yet, or it may have been removed from search at the account holder's request.
            </p>
            <div className="flex flex-col items-center gap-2 text-[12px]">
                <button type="button" onClick={onSwitchTab} className="text-[#ff4500] hover:underline">
                    Switch to {otherTab} →
                </button>
                {hasFilters && (
                    <button type="button" onClick={onClearFilters} className="text-[#ff4500] hover:underline">
                        Clear date filters and retry →
                    </button>
                )}
                <a href={`https://www.reddit.com/search/?q=author%3A%22${query}%22&type=${tab}`}
                   target="_blank" rel="noopener noreferrer"
                   className="text-[#4fbdba] hover:underline">
                    Search Reddit directly →
                </a>
            </div>
        </div>
    );
}

function ErrorState({ message, onRetry }) {
    return (
        <div className="text-center py-16">
            <p className="text-sm text-red-400 mb-1">{message}</p>
            <p className="text-[11px] text-[#5a5a5b] mb-3">The archive may be temporarily unavailable.</p>
            {onRetry && (
                <button type="button" onClick={onRetry} className="text-[12px] text-[#ff4500] hover:underline">
                    Try again →
                </button>
            )}
        </div>
    );
}

// ─── Tab Button ───────────────────────────────────────────────────────────────

function TabBtn({ label, count, countIsPlus, active, onClick }) {
    return (
        <button onClick={onClick}
                className={`relative px-2.5 py-2 text-[13px] sm:px-4 sm:py-2.5 sm:text-sm font-medium transition-colors ${active ? "text-white" : "text-[#818384] hover:text-[#d7dadc]"}`}>
            {label}
            {count > 0 && (
                <span className={`ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full ${active ? "bg-[#ff4500] text-white" : "bg-[#272729] text-[#818384]"}`}>
                    {countIsPlus ? `${count}+` : count}
                </span>
            )}
            {active && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#ff4500] rounded-t" />}
        </button>
    );
}

// ─── Pagination ───────────────────────────────────────────────────────────────

function Pagination({ page, hasPrev, hasNext, onPrev, onNext, loading }) {
    return (
        <div className="flex items-center justify-center gap-3 mt-6">
            <button onClick={onPrev} disabled={!hasPrev || loading} aria-label="Previous page"
                    className="flex items-center justify-center w-10 h-10 rounded border border-[#343536] hover:border-[#818384] text-[#d7dadc] transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                <IconChevronLeft />
            </button>
            <span className="text-[12px] text-[#818384] min-w-[60px] text-center">
                {loading ? <span className="flex justify-center"><IconSpinner /></span> : `Page ${page}`}
            </span>
            <button onClick={onNext} disabled={!hasNext || loading} aria-label="Next page"
                    className="flex items-center justify-center w-10 h-10 rounded border border-[#343536] hover:border-[#818384] text-[#d7dadc] transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                <IconChevronRight />
            </button>
        </div>
    );
}

// ─── Global Chart ─────────────────────────────────────────────────────────────

function TotalActivityChart() {
    const [postsSeries, setPostsSeries] = useState([]);
    const [commentsSeries, setCommentsSeries] = useState([]);
    const [loading, setLoading] = useState(true);

    const precision = "hour";
    const hours = 24 * 7;

    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            const [posts, comments] = await Promise.all([
                fetchTimeSeries("global/posts/count", { precision, hours }),
                fetchTimeSeries("global/comments/count", { precision, hours }),
            ]);

            if (!cancelled) {
                setPostsSeries(posts);
                setCommentsSeries(comments);
                setLoading(false);
            }
        }

        load();
        const id = setInterval(load, 60 * 1000);

        return () => {
            cancelled = true;
            clearInterval(id);
        };
    }, []);

    const width = 900;
    const height = 391;
    const padding = { top: 12, right: 42, bottom: 42, left: 72 };

    const merged = useMemo(() => {
        const byTs = new Map();

        for (const p of postsSeries) {
            const ts = p.date.getTime();
            byTs.set(ts, { date: p.date, posts: p.value, comments: 0 });
        }

        for (const c of commentsSeries) {
            const ts = c.date.getTime();
            const existing = byTs.get(ts);
            if (existing) {
                existing.comments = c.value;
            } else {
                byTs.set(ts, { date: c.date, posts: 0, comments: c.value });
            }
        }

        return Array.from(byTs.values()).sort((a, b) => a.date - b.date);
    }, [postsSeries, commentsSeries]);

    const maxY = Math.max(
        1,
        ...merged.map((p) => Math.max(p.posts ?? 0, p.comments ?? 0))
    );

    const yTicks = 3;
    const xTicks = merged.filter((_, i) => {
        if (merged.length <= 4) return true;
        const step = Math.max(1, Math.floor(merged.length / 4));
        return i % step === 0 || i === merged.length - 1;
    });

    const postsPath = buildLinePath(
        merged.map((p) => ({ date: p.date, value: p.posts })),
        width,
        height,
        padding
    );

    const commentsPath = buildLinePath(
        merged.map((p) => ({ date: p.date, value: p.comments })),
        width,
        height,
        padding
    );

    return (
        <div className="bg-[#1a1a1b] border border-[#343536] rounded-lg overflow-hidden">
            <div className="px-4 py-2 border-b border-[#272729]">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                        <h2 className="text-sm font-semibold text-white">Total Reddit posts and comments</h2>
                        <p className="text-[11px] text-[#818384] mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis">
                            Global Reddit activity over the past week.
                        </p>
                    </div>
                    <div className="flex items-center gap-4 text-[12px]">
                        <div className="flex items-center gap-2 text-[#d7dadc]">
                            <span className="w-3 h-3 rounded-full bg-[#fe5301] inline-block"></span>
                            Posts
                        </div>
                        <div className="flex items-center gap-2 text-[#d7dadc]">
                            <span className="w-3 h-3 rounded-full bg-[#4fbdba] inline-block"></span>
                            Comments
                        </div>
                    </div>
                </div>
            </div>

            <div className="p-3">
                {loading ? (
                    <div className="flex items-center justify-center py-16 gap-3 text-[#818384]">
                        <IconSpinner />
                        <span className="text-sm">Loading chart…</span>
                    </div>
                ) : merged.length === 0 ? (
                    <div className="text-center py-16 text-[#818384] text-sm">
                        No chart data available right now.
                    </div>
                ) : (
                    <div className="w-full overflow-hidden">
                        <svg
                            viewBox={`0 0 ${width} ${height}`}
                            className="w-full h-auto"
                            role="img"
                            aria-label="Line chart of total Reddit posts and comments"
                        >
                            {Array.from({ length: yTicks + 1 }).map((_, i) => {
                                const value = (maxY / yTicks) * i;
                                const y =
                                    height -
                                    padding.bottom -
                                    (value / maxY) * (height - padding.top - padding.bottom);

                                return (
                                    <g key={i}>
                                        <line
                                            x1={padding.left}
                                            x2={width - padding.right}
                                            y1={y}
                                            y2={y}
                                            stroke="#2a2a2b"
                                            strokeWidth="1"
                                        />
                                        <text
                                            x={padding.left - 12}
                                            y={y + 4}
                                            textAnchor="end"
                                            fontSize="23"
                                            fill="#818384"
                                        >
                                            {fmtNum(Math.round(value))}
                                        </text>
                                    </g>
                                );
                            })}

                            {xTicks.map((p, i) => {
                                const minX = merged[0].date.getTime();
                                const maxX = merged[merged.length - 1].date.getTime();
                                const x =
                                    padding.left +
                                    ((p.date.getTime() - minX) / Math.max(maxX - minX, 1)) *
                                    (width - padding.left - padding.right);

                                return (
                                    <g key={i}>
                                        <line
                                            x1={x}
                                            x2={x}
                                            y1={padding.top}
                                            y2={height - padding.bottom}
                                            stroke="#202021"
                                            strokeWidth="1"
                                        />
                                        <text
                                            x={x}
                                            y={height - 12}
                                            textAnchor="middle"
                                            fontSize="23"
                                            fill="#818384"
                                        >
                                            {formatChartTick(p.date, precision, hours)}
                                        </text>
                                    </g>
                                );
                            })}

                            <path
                                d={postsPath}
                                fill="none"
                                stroke="#fe5301"
                                strokeWidth="3"
                                strokeLinecap="square"
                                strokeLinejoin="bevel"
                            />
                            <path
                                d={commentsPath}
                                fill="none"
                                stroke="#4fbdba"
                                strokeWidth="3"
                                strokeLinecap="square"
                                strokeLinejoin="bevel"
                            />
                        </svg>
                    </div>
                )}
            </div>
        </div>
    );
}

// ─── usePaginatedFetch ────────────────────────────────────────────────────────

function SecondaryGlobalChart({
                                  title,
                                  subtitle,
                                  ariaLabel,
                                  leftLabel,
                                  rightLabel,
                                  leftKey,
                                  rightKey,
                                  numberFormatter,
                              }) {
    const [leftSeries, setLeftSeries] = useState([]);
    const [rightSeries, setRightSeries] = useState([]);
    const [loading, setLoading] = useState(true);
    const precision = "hour";
    const hours = 24 * 7;
    const width = 900;
    const height = 391;
    const padding = { top: 12, right: 42, bottom: 42, left: 72 };

    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            const [leftBase, rightBase, leftCount, rightCount] = await Promise.all([
                fetchTimeSeries(leftKey, { precision, hours }),
                fetchTimeSeries(rightKey, { precision, hours }),
                fetchTimeSeries("global/posts/count", { precision, hours }),
                fetchTimeSeries("global/comments/count", { precision, hours }),
            ]);

            if (cancelled) return;

            setLeftSeries(ratioSeries(leftBase, leftCount));
            setRightSeries(ratioSeries(rightBase, rightCount));
            setLoading(false);
        }

        load();
        const id = setInterval(load, 60 * 1000);

        return () => {
            cancelled = true;
            clearInterval(id);
        };
    }, [hours, leftKey, precision, rightKey]);

    const merged = useMemo(
        () => mergeSeries(leftSeries, rightSeries, "left", "right"),
        [leftSeries, rightSeries]
    );

    const maxY = Math.max(1, ...merged.map((p) => Math.max(p.left ?? 0, p.right ?? 0)));
    const yTicks = 3;
    const xTicks = merged.filter((_, i) => {
        if (merged.length <= 4) return true;
        const step = Math.max(1, Math.floor(merged.length / 4));
        return i % step === 0 || i === merged.length - 1;
    });

    const leftPath = buildLinePath(
        merged.map((p) => ({ date: p.date, value: p.left })),
        width,
        height,
        padding
    );
    const rightPath = buildLinePath(
        merged.map((p) => ({ date: p.date, value: p.right })),
        width,
        height,
        padding
    );

    return (
        <div className="bg-[#1a1a1b] border border-[#343536] rounded-lg overflow-hidden">
            <div className="px-4 py-2 border-b border-[#272729]">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                        <h2 className="text-sm font-semibold text-white">{title}</h2>
                        <p className="text-[11px] text-[#818384] mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis">{subtitle}</p>
                    </div>
                    <div className="flex items-center gap-4 text-[12px]">
                        <div className="flex items-center gap-2 text-[#d7dadc]">
                            <span className="w-3 h-3 rounded-full bg-[#fe5301] inline-block"></span>
                            {leftLabel}
                        </div>
                        <div className="flex items-center gap-2 text-[#d7dadc]">
                            <span className="w-3 h-3 rounded-full bg-[#4fbdba] inline-block"></span>
                            {rightLabel}
                        </div>
                    </div>
                </div>
            </div>

            <div className="p-3">
                {loading ? (
                    <div className="flex items-center justify-center py-16 gap-3 text-[#818384]">
                        <IconSpinner />
                        <span className="text-sm">Loading chart...</span>
                    </div>
                ) : merged.length === 0 ? (
                    <div className="text-center py-16 text-[#818384] text-sm">
                        No chart data available right now.
                    </div>
                ) : (
                    <div className="w-full overflow-hidden">
                        <svg
                            viewBox={`0 0 ${width} ${height}`}
                            className="w-full h-auto"
                            role="img"
                            aria-label={ariaLabel}
                        >
                            {Array.from({ length: yTicks + 1 }).map((_, i) => {
                                const value = (maxY / yTicks) * i;
                                const y =
                                    height -
                                    padding.bottom -
                                    (value / maxY) * (height - padding.top - padding.bottom);

                                return (
                                    <g key={i}>
                                        <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} stroke="#2a2a2b" strokeWidth="1" />
                                        <text x={padding.left - 12} y={y + 4} textAnchor="end" fontSize="23" fill="#818384">
                                            {numberFormatter(value)}
                                        </text>
                                    </g>
                                );
                            })}

                            {xTicks.map((p, i) => {
                                const minX = merged[0].date.getTime();
                                const maxX = merged[merged.length - 1].date.getTime();
                                const x =
                                    padding.left +
                                    ((p.date.getTime() - minX) / Math.max(maxX - minX, 1)) *
                                    (width - padding.left - padding.right);

                                return (
                                    <g key={i}>
                                        <line x1={x} x2={x} y1={padding.top} y2={height - padding.bottom} stroke="#202021" strokeWidth="1" />
                                        <text x={x} y={height - 12} textAnchor="middle" fontSize="23" fill="#818384">
                                            {formatChartTick(p.date, precision, hours)}
                                        </text>
                                    </g>
                                );
                            })}

                            <path d={leftPath} fill="none" stroke="#fe5301" strokeWidth="3" strokeLinecap="square" strokeLinejoin="bevel" />
                            <path d={rightPath} fill="none" stroke="#4fbdba" strokeWidth="3" strokeLinecap="square" strokeLinejoin="bevel" />
                        </svg>
                    </div>
                )}
            </div>
        </div>
    );
}

function GlobalChartsPanel({ compact }) {
    return (
        <section className={`mx-auto px-4 mb-8 ${compact ? "mt-3" : "mt-6"}`} style={{ maxWidth: '730px' }}>
            <div className="grid gap-4 md:grid-cols-2">
                <TotalActivityChart />
                <SecondaryGlobalChart
                    title="Average upvotes"
                    subtitle="Average post/comment score over the past week."
                    ariaLabel="Line chart of average post and comment upvotes"
                    leftLabel="Posts"
                    rightLabel="Comments"
                    leftKey="global/posts/sum_score"
                    rightKey="global/comments/sum_score"
                    numberFormatter={(value) => fmtNum(Math.round(value))}
                />
            </div>
        </section>
    );
}

function usePaginatedFetch(type) {
    const [items, setItems] = useState([]);
    // Items on the page before hidden ones are removed; paging depends on this.
    const [count, setCount] = useState(0);
    const [sources, setSources] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [page, setPage] = useState(1);
    const [pageStack, setPageStack] = useState([]);
    const [storedFilters, setStoredFilters] = useState({});
    const [arcticDown, setArcticDown] = useState(false);
    // True once safeFetch has started retrying the current request.
    const [retrying, setRetrying] = useState(false);
    // Arctic's results are on screen and PullPush's have not merged in yet.
    const [pullpushPending, setPullpushPending] = useState(false);

    // Guards against a slow response landing after a newer request has already
    // rendered: only the latest call may write state. The backoff in safeFetch
    // can hold a request open for 10s+, and a PullPush merge can land 30s after
    // Arctic's results, which is plenty of time for the user to have started a
    // different search.
    const seqRef = useRef(0);

    // onPage receives the page's time bounds, or null for an empty page, each
    // time it renders: once with Arctic's results and again when PullPush merges
    // in. Resolves false when a newer request superseded this one before
    // anything rendered.
    const _fetch = useCallback(async (username, pagination, filters, onPage) => {
        const seq = ++seqRef.current;
        const isLatest = () => seq === seqRef.current;
        const show = ({ items: data, count: total, bounds, sources: srcs, arcticDown: down }) => {
            setItems(data);
            setCount(total);
            setSources(srcs);
            setArcticDown(down);
            onPage(bounds);
        };
        const settle = () => {
            if (!isLatest()) return;
            setPullpushPending(false);
            setRetrying(false);
        };
        setLoading(true);
        setRetrying(false);
        setPullpushPending(false);
        setError(null);
        const onRetry = () => { if (isLatest()) setRetrying(true); };
        let rest = null;
        try {
            const result = await fetchBoth(username, type, pagination, filters, { onRetry });
            if (!isLatest()) return false;
            show(result);
            if (result.rest) {
                rest = result.rest;
                setPullpushPending(true);
                rest.then((merged) => { if (isLatest()) show(merged); })
                    .catch(() => { /* keep Arctic's results */ })
                    .finally(settle);
            }
            return true;
        } catch (err) {
            if (!isLatest()) return false;
            setError(err.message);
            setItems([]);
            setCount(0);
            onPage(null);
            return true;
        } finally {
            if (isLatest()) setLoading(false);
            if (!rest) settle();
        }
    }, [type]);

    const reset = useCallback(async (username, filters = {}) => {
        setPage(1);
        setPageStack([]);
        setStoredFilters(filters);
        await _fetch(username, {}, filters, (bounds) => {
            if (bounds) setPageStack([bounds]);
        });
    }, [_fetch]);

    const goNext = useCallback(async (username) => {
        const current = pageStack[pageStack.length - 1];
        if (!current) return;
        let added = false;
        const shown = await _fetch(username, { before: current.lastUtc }, storedFilters, (bounds) => {
            if (!bounds) return;
            // A PullPush merge replaces the entry Arctic's results added. Read
            // `added` now; React may run the updater after it changes.
            const replace = added;
            setPageStack((prev) => [...(replace ? prev.slice(0, -1) : prev), bounds]);
            if (!replace) setPage((p) => p + 1);
            added = true;
        });
        if (shown) window.scrollTo({ top: 0, behavior: "smooth" });
    }, [_fetch, pageStack, storedFilters]);

    const goPrev = useCallback(async (username) => {
        if (pageStack.length <= 1) return;
        const newStack = pageStack.slice(0, -1);
        // The page being returned to starts where the one before it ends.
        const prevEntry = newStack[newStack.length - 2];
        let moved = false;
        const shown = await _fetch(username, prevEntry ? { before: prevEntry.lastUtc } : {}, storedFilters, (bounds) => {
            const stack = [...newStack];
            if (bounds) stack[stack.length - 1] = bounds;
            setPageStack(stack);
            if (!moved) setPage((p) => p - 1);
            moved = true;
        });
        if (shown) window.scrollTo({ top: 0, behavior: "smooth" });
    }, [_fetch, pageStack, storedFilters]);

    // Wipe back to the empty state without touching the network. Used for blocked
    // accounts, which must render as "no results" without any archive request
    // going out — a request would both leak the lookup and let a caller infer the
    // block from the response.
    const clear = useCallback(() => {
        // Drop requests still in flight, so an earlier search's PullPush merge
        // cannot land under a blocked name.
        seqRef.current++;
        setItems([]);
        setCount(0);
        setSources([]);
        setError(null);
        setLoading(false);
        setRetrying(false);
        setPullpushPending(false);
        setPage(1);
        setPageStack([]);
        setStoredFilters({});
        setArcticDown(false);
    }, []);

    const hasNext = count >= LIMIT;
    // Every item on this page is hidden, but there are other pages to move to.
    const allHidden = items.length === 0 && count > 0 && (hasNext || page > 1);

    return { items, hasNext, allHidden, sources, loading, retrying, pullpushPending, error, page, arcticDown, reset, clear, goNext, goPrev };
}

function DownloadInfo({ username }) {
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const [files, setFiles] = useState(null);
    const request = useRef(null);

    useEffect(() => () => request.current?.abort(), []);

    async function prepare() {
        if (request.current) return;
        const controller = new AbortController();
        const { signal } = controller;
        request.current = controller;
        setError("");
        setFiles(null);
        try {
            const result = await exportHistory({
                sources: ["arctic", "pullpush"],
                pageSize: LIMIT,
                checkAccess: async () => !(await isBlockedUser(username)),
                fetchPage: async (source, type, before, signal) => {
                    const url = new URL(buildUrls(username, type, { before })[source]);
                    if (source === "pullpush") url.searchParams.set("size", LIMIT);
                    const { data, ok } = await safeFetch(url.href, {
                        signal,
                        retries: 6,
                        // Arctic Shift uses a 422 "Timeout. Maybe slow down a bit"
                        // for its dynamic rate limit, especially while walking a
                        // long history. Wait for X-RateLimit-Reset and retry.
                        retryStatuses: [422, 429, 500, 502, 503, 504],
                        maxRetryAfterMs: 120000,
                        onRetry: () => setStatus(`Archive is busy. Waiting before retrying ${type}…`),
                    });
                    return ok ? data : null;
                },
                lookupPost,
                signal,
                onProgress: setStatus,
            });
            if (!signal.aborted) {
                if (!result.posts.length && !result.comments.length) setError("No history is available to download.");
                else setFiles(result);
            }
        } catch (err) {
            if (!signal.aborted) setError(err.message || "Could not prepare the download. Please try again.");
        } finally {
            if (!signal.aborted) setStatus("");
            controller.abort();
            request.current = null;
        }
    }

    const buttonClass = "px-3 py-1.5 rounded-sm border border-[#343536] text-[12px] font-medium text-[#d7dadc] hover:border-[#ff4500] disabled:opacity-50 transition-colors";
    return (
        <div className="mb-4 flex flex-wrap items-center gap-2">
            <button type="button" className={buttonClass} onClick={prepare} disabled={!!status}>Download Info</button>
            {files && (
                <>
                    <button type="button" className={buttonClass} onClick={() => downloadJson(username, "posts", files.posts)}>
                        Download Posts JSON ({files.posts.length})
                    </button>
                    <button type="button" className={buttonClass} onClick={() => downloadJson(username, "comments", files.comments)}>
                        Download Comments JSON ({files.comments.length})
                    </button>
                </>
            )}
            <p role="status" className="text-[11px] text-[#818384]">
                {status || error || (files?.partial ? "Some archive results were unavailable. These downloads may be incomplete." : "Exports available archive history without search filters.")}
            </p>
        </div>
    );
}

// ─── Dino Game (shown during maintenance) ──────────────────────────────────────

function DinoGame() {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        const W = canvas.width;
        const H = canvas.height;
        const GROUND_Y = H - 22;
        const BG = "#1a1a1b";
        const FG = "#ff4500";
        const MUTED = "#818384";

        let state = "ready"; // ready | running | over
        const dino = { x: 28, w: 22, h: 26, y: GROUND_Y - 26, vy: 0, onGround: true };
        let obstacles = [];
        let speed = 5;
        let score = 0;
        let hi = Number(localStorage.getItem("dinoHi") || 0);
        let spawnIn = 60;
        let legFrame = 0;
        let raf;
        let last = performance.now(); // for frame-rate-independent motion

        function resetGame() {
            dino.y = GROUND_Y - dino.h;
            dino.vy = 0;
            dino.onGround = true;
            obstacles = [];
            speed = 5;
            score = 0;
            spawnIn = 60;
            legFrame = 0;
        }

        function jump() {
            if (state === "ready") { state = "running"; dino.vy = -13; dino.onGround = false; return; }
            if (state === "over") { resetGame(); state = "running"; return; }
            if (state === "running" && dino.onGround) { dino.vy = -13; dino.onGround = false; }
        }

        function spawn() {
            const h = 18 + Math.random() * 22;
            const w = 10 + Math.random() * 12;
            obstacles.push({ x: W + 10, y: GROUND_Y - h, w, h });
        }

        function drawDino() {
            const { x, y, w, h } = dino;
            ctx.fillStyle = FG;
            ctx.fillRect(x, y + 4, w - 8, h - 8);          // torso
            ctx.fillRect(x + w - 9, y, 9, 10);             // head
            ctx.fillRect(x - 3, y + 6, 4, 5);              // tail
            // legs
            ctx.fillRect(x + 2, y + h - 4, 3, 4);
            ctx.fillRect(x + w - 13, y + h - 4, 3, 4);
            if (state === "running" && dino.onGround) {
                const step = Math.floor(legFrame / 6) % 2;
                ctx.fillStyle = BG;
                if (step === 0) ctx.fillRect(x + 2, y + h - 4, 3, 4);
                else ctx.fillRect(x + w - 13, y + h - 4, 3, 4);
                ctx.fillStyle = FG;
            }
            // eye
            ctx.fillStyle = BG;
            ctx.fillRect(x + w - 4, y + 2, 2, 2);
            ctx.fillStyle = FG;
        }

        function drawCactus(o) {
            ctx.fillStyle = FG;
            ctx.fillRect(o.x + o.w / 2 - 2, o.y, 4, o.h);          // stem
            ctx.fillRect(o.x, o.y + o.h * 0.35, 3, o.h * 0.4);     // left arm
            ctx.fillRect(o.x + o.w - 3, o.y + o.h * 0.25, 3, o.h * 0.4); // right arm
        }

        function tick(now) {
            // Frame-rate-independent timestep: how many 60fps-frames this frame
            // represents. Clamped so a lag spike or 120Hz screen can't double the
            // game speed or teleport the dino through an obstacle.
            const f = Math.min(2.5, (now - last) / (1000 / 60));
            last = now;

            ctx.clearRect(0, 0, W, H);
            ctx.fillStyle = BG;
            ctx.fillRect(0, 0, W, H);

            // ground
            ctx.strokeStyle = MUTED;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, GROUND_Y + 0.5);
            ctx.lineTo(W, GROUND_Y + 0.5);
            ctx.stroke();

            if (state === "running") {
                dino.vy += 0.95 * f;
                dino.y += dino.vy * f;
                if (dino.y >= GROUND_Y - dino.h) { dino.y = GROUND_Y - dino.h; dino.vy = 0; dino.onGround = true; }

                spawnIn -= f;
                if (spawnIn <= 0) { spawn(); spawnIn = Math.max(45, 95 - speed * 3) + Math.random() * 45; }
                obstacles.forEach((o) => { o.x -= speed * f; });
                obstacles = obstacles.filter((o) => o.x + o.w > 0);

                for (const o of obstacles) {
                    if (dino.x < o.x + o.w && dino.x + dino.w > o.x &&
                        dino.y < o.y + o.h && dino.y + dino.h > o.y) {
                        state = "over";
                        if (score > hi) { hi = Math.floor(score); localStorage.setItem("dinoHi", String(hi)); }
                    }
                }

                score += 0.15 * f;
                speed = Math.min(18, speed + 0.006 * f);
                legFrame += f;
            }

            drawDino();
            obstacles.forEach(drawCactus);

            // score
            ctx.fillStyle = MUTED;
            ctx.font = "12px monospace";
            ctx.textAlign = "right";
            ctx.fillText(`HI ${String(Math.floor(hi)).padStart(5, "0")}  ${String(Math.floor(score)).padStart(5, "0")}`, W - 8, 16);
            ctx.textAlign = "left";

            if (state === "ready") {
                ctx.fillStyle = MUTED;
                ctx.font = "12px monospace";
                ctx.textAlign = "center";
                ctx.fillText("Press Space or tap to play", W / 2, H / 2);
                ctx.textAlign = "left";
            }
            if (state === "over") {
                ctx.fillStyle = FG;
                ctx.font = "bold 14px monospace";
                ctx.textAlign = "center";
                ctx.fillText("G A M E   O V E R", W / 2, H / 2 - 4);
                ctx.fillStyle = MUTED;
                ctx.font = "11px monospace";
                ctx.fillText("Press Space or tap to restart", W / 2, H / 2 + 14);
                ctx.textAlign = "left";
            }

            raf = requestAnimationFrame(tick);
        }

        function onKey(e) {
            const tag = e.target && e.target.tagName;
            // Don't hijack the search bar — or buttons, where Space must
            // activate the control (e.g. "Try again" right below the game).
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
            if (e.code === "Space" || e.code === "ArrowUp") { e.preventDefault(); jump(); }
        }
        function onPointer(e) {
            e.preventDefault();
            if (document.activeElement && document.activeElement !== canvas) document.activeElement.blur();
            canvas.focus();
            jump();
        }

        window.addEventListener("keydown", onKey);
        canvas.addEventListener("pointerdown", onPointer);
        raf = requestAnimationFrame(tick);

        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener("keydown", onKey);
            canvas.removeEventListener("pointerdown", onPointer);
        };
    }, []);

    return (
        <div className="mt-6 text-center">
            <p className="text-[#818384] text-xs mb-2">Bored while you wait? Press Space or tap to jump.</p>
            <canvas
                ref={canvasRef}
                width={600}
                height={240}
                tabIndex={0}
                className="w-full max-w-md mx-auto rounded-lg border border-[#343536] cursor-pointer touch-none select-none focus:outline-none focus:border-[#ff4500]"
            />
        </div>
    );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

const TABS = ["posts", "comments"];

// Keyword filter input with a search-bar style clear X (shown while non-empty).
// Used on the landing Advanced filters and above the results next to the sort.
function KeywordsInput({ keywords, setKeywords, onEnter, className = "" }) {
    return (
        <div className={`relative ${className}`}>
            <svg aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#818384] pointer-events-none"
                 fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
            <input
                aria-label="Filter keywords"
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                onKeyDown={onEnter ? (e) => { if (e.key === "Enter") onEnter(); } : undefined}
                placeholder="Filter Keywords"
                className="w-full bg-[#1a1a1b] border border-[#343536] rounded pl-8 py-1 pr-7 text-[16px] sm:text-[12px] text-white placeholder-[#818384] focus:outline-none focus:border-[#ff4500] transition-colors"
            />
            {keywords && (
                <button
                    type="button"
                    aria-label="Clear keywords"
                    onClick={() => setKeywords("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#818384] hover:text-[#d7dadc] transition-colors"
                >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeWidth={2} d="M6 6l12 12M18 6L6 18" />
                    </svg>
                </button>
            )}
        </div>
    );
}

// "During" + calendar icon; the icon opens a small popup with the From/To
// date pickers. Used by both the landing Advanced filters and the results
// Filters panel; the icon turns orange while a date range is set.
function DateRangeControl({ dateFrom, dateTo, setDateFrom, setDateTo }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
        if (!open) return;
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [open]);
    return (
        <div ref={ref} className="relative flex items-center gap-1.5">
            <span className="text-[11px] text-[#818384]">During</span>
            <button
                type="button"
                aria-label="Pick date range"
                aria-expanded={open}
                onClick={() => setOpen(v => !v)}
                className={`transition-colors ${dateFrom || dateTo ? "text-[#ff4500]" : "text-[#818384] hover:text-[#d7dadc]"}`}
            >
                <IconCalendar />
            </button>
            {open && (
                <div className="absolute left-0 top-full mt-2 z-40 flex flex-col items-start gap-1 bg-[#1a1a1b] border border-[#343536] rounded p-3 shadow-lg">
                    <span className="text-[11px] text-[#818384]">From</span>
                    <input aria-label="Date from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                           className="bg-[#0d0d0d] border border-[#343536] rounded-sm px-2 py-1 text-[16px] sm:text-[12px] text-[#d7dadc] focus:outline-none focus:border-[#ff4500] transition-colors [color-scheme:dark]" />
                    <span className="text-[11px] text-[#818384] mt-1">To</span>
                    <input aria-label="Date to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                           className="bg-[#0d0d0d] border border-[#343536] rounded-sm px-2 py-1 text-[16px] sm:text-[12px] text-[#d7dadc] focus:outline-none focus:border-[#ff4500] transition-colors [color-scheme:dark]" />
                </div>
            )}
        </div>
    );
}

export default function App() {
    const initialUser = useMemo(() => normalizeUsername(new URLSearchParams(window.location.search).get("u")), []);
    const initialSearchStarted = useRef(false);
    const [username, setUsername] = useState(initialUser);
    const [query, setQuery] = useState(initialUser);
    const [activeTab, setActiveTab] = useState("posts");
    const [searched, setSearched] = useState(
        () => !!initialUser || new URLSearchParams(window.location.search).has("dino")
    );
    const [initialLoading, setInitialLoading] = useState(!!initialUser);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [subreddit, setSubreddit] = useState("");
    const [nsfwOnly, setNsfwOnly] = useState(false); // checked = only NSFW posts
    const [deletedOnly, setDeletedOnly] = useState(false); // checked = only removed/deleted items
    const [keywords, setKeywords] = useState(""); // full-text search within the user's history
    const [appliedSubreddit, setAppliedSubreddit] = useState("");
    const [sortOrder, setSortOrder] = useState("desc");
    const [showGraphs, setShowGraphs] = useState(false);
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [showResultsFilters, setShowResultsFilters] = useState(false);
    const [suggestionIdx, setSuggestionIdx] = useState(0);
    const EXAMPLE_USERS = ["spez", "GallowBoob", "Unidan", "kn0thing"];

    // ?dino in the URL forces the maintenance screen (which hosts the dino game)
    // so it can be tested without waiting for a real Arctic Shift outage. It
    // keeps forcing it no matter what searches or retries do — it's a test
    // hook, so it must not be clearable from the UI.
    const dinoForced = useMemo(
        () => new URLSearchParams(window.location.search).has("dino"), []
    );
    const [searchBlocked, setSearchBlocked] = useState(false);

    const posts = usePaginatedFetch("posts");
    const comments = usePaginatedFetch("comments");

    const arcticIsDown = dinoForced || posts.arcticDown || comments.arcticDown;

    // Outage state comes only from real searches. There is deliberately no
    // health ping on page load: it spent one of each visitor's Arctic Shift
    // requests before they searched, and a single failed ping showed the
    // outage banner even when searches would have worked.

    useEffect(() => {
        document.title = searched && query
            ? `u/${query} – Rosint`
            : "Rosint - View Deleted Reddit Posts, Comments & Private Profiles";
    }, [searched, query]);

    useEffect(() => {
        if (searched) return;
        const id = setInterval(() => setSuggestionIdx(i => (i + 1) % 4), 2500);
        return () => clearInterval(id);
    }, [searched]);

    const buildFilters = useCallback(() => {
        const f = {};
        if (dateFrom) f.dateFrom = Math.floor(new Date(dateFrom).getTime() / 1000);
        if (dateTo) f.dateTo = Math.floor(new Date(dateTo).getTime() / 1000);
        if (subreddit.trim()) f.subreddit = subreddit.trim();
        if (nsfwOnly) f.over18 = true;
        if (deletedOnly) f.deletedOnly = true;
        if (keywords.trim()) f.keywords = keywords.trim();
        return f;
    }, [dateFrom, dateTo, subreddit, nsfwOnly, deletedOnly, keywords]);

    const hasFilters = dateFrom || dateTo || subreddit.trim() || nsfwOnly || deletedOnly || keywords.trim();

    // A blocked account should be indistinguishable from one the archives simply
    // have nothing for. Announcing the block leaks that the person asked to be
    // removed, which is its own piece of information about them. So we mimic the
    // shape of a real search: the same spinner for a plausible stretch, then the
    // same empty state. Returning instantly would give it away on timing alone.
    //
    // Nothing here touches the network — posts/comments are cleared locally, and
    // UserSummary is suppressed at the render site because it would otherwise
    // fetch and display real archive counts for the account.
    const runDecoySearch = useCallback(async () => {
        posts.clear();
        comments.clear();
        setSearchBlocked(true);
        setInitialLoading(true);
        await sleep(1000 + Math.random() * 2000);
        setInitialLoading(false);
    }, [posts, comments]);

    useEffect(() => {
        if (!initialUser || initialSearchStarted.current) return;
        initialSearchStarted.current = true;
        // The initial state raises the spinner before rendering a deep link,
        // so UserSummary cannot fetch before the asynchronous block check.
        isBlockedUser(initialUser).then((blocked) => {
            if (blocked) { runDecoySearch(); return; }
            setSearchBlocked(false);
            setInitialLoading(true);
            Promise.all([posts.reset(initialUser, {}), comments.reset(initialUser, {})]).then(() => {
                setInitialLoading(false);
            });
        });
    }, [initialUser, posts, comments, runDecoySearch]);

    const searchUser = useCallback(async (rawUser, { push = true } = {}) => {
        const user = normalizeUsername(rawUser);
        if (!user) return;
        if (push) {
            const url = new URL(window.location.href);
            url.searchParams.set("u", user);
            window.history.pushState({}, "", url);
        }
        setUsername(user);
        setQuery(user);
        setSearched(true);
        // Same reason as the deep-link path above: raise the spinner before the
        // async block check so UserSummary can't mount against a blocked name.
        setInitialLoading(true);
        if (await isBlockedUser(user)) { await runDecoySearch(); return; }
        setSearchBlocked(false);
        setInitialLoading(true);
        const filters = buildFilters();
        await Promise.all([posts.reset(user, filters), comments.reset(user, filters)]);
        setAppliedSubreddit(subreddit.trim());
        setInitialLoading(false);
    }, [buildFilters, posts, comments, subreddit, runDecoySearch]);

    // Browser back/forward: re-run the search in the URL, or return to the landing page
    useEffect(() => {
        const onPop = () => {
            const u = normalizeUsername(new URLSearchParams(window.location.search).get("u"));
            if (u) {
                searchUser(u, { push: false });
            } else {
                setSearched(false);
                setUsername("");
                setQuery("");
            }
        };
        window.addEventListener("popstate", onPop);
        return () => window.removeEventListener("popstate", onPop);
    }, [searchUser]);

    const handleSubmit = useCallback(async (e) => {
        e.preventDefault();
        const user = username.trim();
        if (!user) return;
        await searchUser(user);
    }, [username, searchUser]);

    // Every path that can start an archive fetch has to consult the blocklist,
    // not just the two search entry points. Retry and Clear both take the name
    // from state and refetch, so without this a blocked search could be turned
    // into a real one by pressing a button that is still on screen.
    const fetchOrDecoy = useCallback(async (name, filters) => {
        // Raise the spinner first so Retry shows its loading state while
        // isBlockedUser runs.
        setInitialLoading(true);
        if (await isBlockedUser(name)) { await runDecoySearch(); return; }
        setSearchBlocked(false);
        setInitialLoading(true);
        await Promise.all([posts.reset(name, filters), comments.reset(name, filters)]);
        setInitialLoading(false);
    }, [posts, comments, runDecoySearch]);

    const handleRetry = useCallback(async () => {
        if (!query) return;
        await fetchOrDecoy(query, buildFilters());
    }, [query, buildFilters, fetchOrDecoy]);

    const clearFilters = useCallback(async () => {
        setDateFrom("");
        setDateTo("");
        setSubreddit("");
        setNsfwOnly(false);
        setDeletedOnly(false);
        setKeywords("");
        setAppliedSubreddit("");
        if (!query) return;
        await fetchOrDecoy(query, {});
    }, [query, fetchOrDecoy]);

    const applyFilters = useCallback(async () => {
        if (!query) return;
        setAppliedSubreddit(subreddit.trim());
        await fetchOrDecoy(query, buildFilters());
    }, [query, subreddit, buildFilters, fetchOrDecoy]);

    const active = activeTab === "posts" ? posts : comments;
    const allSources = [...new Set([...posts.sources, ...comments.sources])];
    const pullpushPending = posts.pullpushPending || comments.pullpushPending;
    const pagination = (
        <Pagination
            page={active.page}
            hasPrev={active.page > 1}
            hasNext={active.hasNext}
            onPrev={() => active.goPrev(query)}
            onNext={() => active.goNext(query)}
            loading={active.loading}
        />
    );

    return (
        <div className="min-h-screen min-h-svh flex flex-col bg-[#0d0d0d] text-[#d7dadc]" style={{ fontFamily: "'Sora', sans-serif" }}>
            <style>{`
                @keyframes face-in {
                    0%   { transform: translate(-50%, -50%) scale(0.1); opacity: 0; }
                    20%  { opacity: 1; }
                    65%  { transform: translate(-50%, -50%) scale(1.15); }
                    80%  { transform: translate(-50%, -50%) scale(0.94); }
                    100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
                }

                @keyframes face-bob {
                    0%,100% { transform: translate(-50%, -52%); }
                    50%     { transform: translate(-50%, -48%); }
                }

                @keyframes blush-pulse {
                    0%,100% { opacity: 0.55; }
                    50%     { opacity: 0.85; }
                }

                @keyframes eye-blink {
                    0%,90%,100% { transform: scaleY(1); }
                    95%         { transform: scaleY(0.08); }
                }

                .anime-face-svg {
                    width: 36px;
                    height: 36px;
                    display: block;
                    opacity: 0;
                    transform: translate(-50%, -50%) scale(0.1);
                    pointer-events: none;
                    position: absolute;
                    left: 20px;
                    top: 50%;
                    z-index: 10;
                    overflow: visible;
                }

                .logo-btn:hover .anime-face-svg {
                    animation:
                        face-in 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) forwards,
                        face-bob 2.2s ease-in-out 0.55s infinite;
                }

                .logo-btn:hover .face-blush {
                    animation: blush-pulse 2s ease-in-out 0.55s infinite;
                }

                .logo-btn:hover .face-eye-l,
                .logo-btn:hover .face-eye-r {
                    transform-origin: center;
                    animation: eye-blink 3.5s ease-in-out 1s infinite;
                }

                @keyframes back-arrow-in {
                    from { opacity: 0; transform: translateX(6px) scale(0.5); }
                    to   { opacity: 0.85; transform: translateX(0) scale(1); }
                }

                .back-arrow-svg {
                    /* Laid out to cover the 40px logo exactly. Every value here is
                       an integer (50% of the 40px button is 20, less the 20px
                       margin = 0), so the glyph's edges land on the same device
                       pixels as the logo's at any zoom level. Glyph size is set by
                       the padded viewBox, not by shrinking this box. */
                    width: 40px;
                    height: 40px;
                    opacity: 0.85;
                    display: block;
                    position: absolute;
                    left: 0;
                    top: 50%;
                    margin-top: -20px;
                    z-index: 11;
                    pointer-events: none;
                    /* backwards, not both: a filled animation outranks normal
                       declarations, so both would pin opacity at 1 and the hover
                       rule below could never take effect. backwards still avoids
                       a flash before the animation starts. */
                    animation: back-arrow-in 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
                    transition: opacity 0.2s ease-out;
                }

                /* Hovering reveals the face instead — get out of its way. */
                .logo-btn:hover .back-arrow-svg {
                    opacity: 0;
                }

                @media (prefers-reduced-motion: reduce) {
                    .back-arrow-svg { animation: none; }
                }
            `}</style>

            {SITE_DOWN && <DowntimeNotice />}

            <header className="border-b border-[#1c1c1d] bg-[#0d0d0d] sticky top-0 z-20">
                <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
                    <button
                        aria-label={searched ? "Back to homepage" : "Go to homepage"}
                        onClick={() => { setSearched(false); setUsername(""); setQuery(""); setDateFrom(""); setDateTo(""); setSubreddit(""); setNsfwOnly(false); setDeletedOnly(false); setKeywords(""); window.history.pushState({}, "", "/"); }}
                        className="logo-btn group flex items-center gap-2 relative"
                    >
                        <picture>
                            <source srcSet="/bot.webp" type="image/webp" />
                            <img src="/bot.png" alt="logo" width="40" height="40" className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
                        </picture>
                        <span className="text-[22px] font-semibold tracking-tight text-white whitespace-nowrap max-w-0 overflow-hidden opacity-0 group-hover:max-w-xs group-hover:opacity-100 transition-all duration-700 ease-out">
                            reddit<span className="text-[#fe5301]">OSINT</span>
                        </span>
                        <span className="text-[11px] text-[#818384] border border-[#343536] rounded px-1.5 py-0.5 flex-shrink-0">v1.0</span>
                        {searched && <BackArrow />}
                        <AnimeFace />
                    </button>
                    <div className="flex-1 flex justify-end items-center gap-4">
                        <a href="/changelog.html" target="_blank" rel="noopener noreferrer"
                           title="info"
                           className="text-[11px] text-[#818384] hover:text-[#d7dadc] border border-[#343536] hover:border-[#818384] rounded px-2.5 py-1 transition-colors">
                            info
                        </a>
                        <a href="https://github.com/zuxu4n/RedditOsint" target="_blank" rel="noopener noreferrer"
                           title="GitHub" className="text-[#818384] hover:text-white transition-colors">
                            <svg className="w-7 h-7" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z"/>
                            </svg>
                        </a>
                    </div>
                </div>
            </header>

            <main className="flex-1">
                <div className={`max-w-3xl mx-auto px-4 transition-all duration-300 ${searched ? "pt-6" : "pt-20"}`}>
                    {!searched && (
                        <div className="text-center mb-2">
                            <h1 className="sr-only">Rosint — Search deleted Reddit posts, removed comments, and private profiles</h1>
                            <picture>
                                <source srcSet="/rosintTitle.webp" type="image/webp" />
                                <img src="/rosintTitle.png" alt="redditOSINT" width="578" height="284" fetchPriority="high" className="mx-auto mb-4" style={{ width: "578px", maxWidth: "90vw" }} />
                            </picture>
                            <p className="text-sm text-[#cccccc]">Search any Reddit username to view their <u>deleted posts</u>, <u>removed comments</u>, and <u>private profiles</u>.</p>
                        </div>
                    )}

                    <div className="relative mx-auto" style={{ maxWidth: searched ? '100%' : '690px' }}>
                        {!searched && (
                            <div className="absolute right-full top-1/2 -translate-y-1/2 mr-4 hidden sm:block" style={{ whiteSpace: 'nowrap' }}>
                                <button
                                    type="button"
                                    onClick={() => searchUser(EXAMPLE_USERS[suggestionIdx])}
                                    className="relative bg-[#1a1a1b] border border-[#343536] hover:border-[#ff4500] rounded-lg px-3 py-2 text-[12px] text-[#818384] hover:text-[#d7dadc] transition-colors group"
                                >
                                    Try <span className="text-[#ff4500]">u/{EXAMPLE_USERS[suggestionIdx]}</span>
                                    {/* tail border */}
                                    <span className="absolute left-full top-1/2 -translate-y-1/2 border-l-[#343536] group-hover:border-l-[#ff4500] transition-colors" style={{ width: 0, height: 0, borderTop: '6px solid transparent', borderBottom: '6px solid transparent', borderLeftWidth: '8px', borderLeftStyle: 'solid' }} />
                                    {/* tail fill */}
                                    <span className="absolute top-1/2 -translate-y-1/2" style={{ left: 'calc(100% - 1px)', width: 0, height: 0, borderTop: '5px solid transparent', borderBottom: '5px solid transparent', borderLeftWidth: '7px', borderLeftStyle: 'solid', borderLeftColor: '#1a1a1b' }} />
                                </button>
                            </div>
                        )}
                        <form onSubmit={handleSubmit} className="flex gap-2">
                            <div className="relative" style={{ flex: "1 1 0" }}>
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#cccccc] text-sm font-medium select-none">u/</span>
                                <input aria-label="Reddit username" type="text" value={username} onChange={(e) => setUsername(e.target.value)}
                                       placeholder="username"
                                       className="w-full bg-[#1a1a1b] border border-[#343536] rounded pl-8 pr-3 py-2.5 text-base sm:text-sm text-white placeholder-[#818384] focus:outline-none focus:border-[#ff4500] transition-colors"
                                       autoFocus />
                            </div>
                            <button type="submit" disabled={!username.trim() || initialLoading}
                                    className="flex items-center gap-2 bg-[#ff4500] hover:bg-[#e03d00] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-sm px-5 py-2.5 rounded transition-colors flex-shrink-0">
                                {initialLoading ? <IconSpinner /> : <IconSearch />}
                                {initialLoading && "Searching…"}
                            </button>
                        </form>
                    </div>

                    {!searched && (
                        <div className="flex flex-wrap items-center gap-2 mt-3 mx-auto" style={{ maxWidth: '690px' }}>
                            <button
                                type="button"
                                onClick={() => setShowAdvancedFilters(f => !f)}
                                className="flex items-center gap-1.5 text-[12px] text-[#818384] hover:text-[#d7dadc] transition-colors"
                            >
                                Advanced filters
                                <svg aria-hidden="true" className={`w-3 h-3 transition-transform duration-200 ${showAdvancedFilters ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowGraphs(g => !g)}
                                className="flex items-center gap-1.5 ml-auto text-[12px] text-[#818384] hover:text-[#d7dadc] transition-colors"
                            >
                                {showGraphs ? "Hide graphs" : "Show graphs"}
                                <svg aria-hidden="true" className={`w-3 h-3 transition-transform duration-200 ${showGraphs ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>
                            {showAdvancedFilters && (
                                <div className="w-full flex flex-col gap-2 mt-1 items-start">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <DateRangeControl dateFrom={dateFrom} dateTo={dateTo} setDateFrom={setDateFrom} setDateTo={setDateTo} />
                                        <div className="flex items-center gap-2 w-full sm:w-auto">
                                        <span className="text-[11px] text-[#818384]">in</span>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#818384] text-sm font-medium select-none">r/</span>
                                            <input
                                                aria-label="Filter by subreddit"
                                                type="text"
                                                value={subreddit}
                                                onChange={(e) => setSubreddit(e.target.value.replace(/^r\//, ""))}
                                                placeholder="subreddit"
                                                className="bg-[#1a1a1b] border border-[#343536] rounded pl-8 pr-3 py-1 text-[16px] sm:text-[12px] text-white placeholder-[#818384] focus:outline-none focus:border-[#ff4500] transition-colors"
                                            />
                                        </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={nsfwOnly}
                                                onChange={(e) => setNsfwOnly(e.target.checked)}
                                                className="w-3.5 h-3.5 accent-[#ff4500] cursor-pointer"
                                            />
                                            <span className="text-[11px] text-[#818384]">NSFW only</span>
                                        </label>
                                        <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={deletedOnly}
                                                onChange={(e) => setDeletedOnly(e.target.checked)}
                                                className="w-3.5 h-3.5 accent-[#ff4500] cursor-pointer"
                                            />
                                            <span className="text-[11px] text-[#818384]">Deleted only</span>
                                        </label>
                                        <KeywordsInput keywords={keywords} setKeywords={setKeywords} className="w-[180px]" />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {!searched && showGraphs && <GlobalChartsPanel compact={showAdvancedFilters} />}

                {/* Blocked accounts deliberately have no screen of their own — they
                    fall through to the normal results path and land on EmptyState,
                    so they look like any other account the archives have nothing
                    for. See runDecoySearch. */}

                {searched && !searchBlocked && arcticIsDown && (
                    <div className="max-w-md mx-auto px-4 mt-12 pb-16">
                        <div className="border border-[#3a3320] bg-[#1a1a1b] rounded-xl px-7 pt-10 pb-5 text-center shadow-lg shadow-black/30">
                            <p className="text-[#f3f4f3] text-lg font-semibold mb-2">
                                Sorry about that!
                            </p>
                            <p className="text-[#a8a8a9] text-sm leading-relaxed">
                                The archive we search is busy right now. Please try again in a few seconds. If the error persists, it may be down for a couple of hours.
                            </p>
                            <DinoGame />
                            <button
                                onClick={handleRetry}
                                disabled={initialLoading}
                                className="mt-4 px-4 py-2 rounded-md bg-[#ff4500] hover:bg-[#fe5301] text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {initialLoading ? "Retrying…" : "Try again"}
                            </button>
                        </div>
                    </div>
                )}

                {searched && (searchBlocked || !arcticIsDown) && (
                    <div className="max-w-3xl mx-auto px-4 mt-4 pb-16">
                        {!initialLoading && (
                            <div className="flex items-center justify-between gap-2 mb-4">
                                <div className="text-[12px] text-[#818384]">
                                    <p>
                                        Results for <span className="text-[#ff4500] font-medium">u/{query}</span>
                                        {allSources.length > 0 && (
                                            <> · {allSources.map((src, i) => {
                                                const url = src === "Arctic Shift"
                                                    ? "https://github.com/ArthurHeitmann/arctic_shift"
                                                    : "https://pullpush.io/";
                                                return (
                                                    <span key={src}>
                                                        {i > 0 && <span className="text-[#818384]"> + </span>}
                                                        <a href={url} target="_blank" rel="noopener noreferrer"
                                                           className="text-white hover:underline transition-colors">
                                                            {src}
                                                        </a>
                                                    </span>
                                                );
                                            })}</>
                                        )}
                                    </p>
                                    {appliedSubreddit && (
                                        <p className="text-[#818384] mt-0.5">in <span className="text-[#ff4500] font-medium">r/{appliedSubreddit}</span></p>
                                    )}
                                    {/* Kept mounted (empty) so screen readers announce the note. */}
                                    <p role="status" className={`text-[11px] text-[#818384] ${pullpushPending ? "mt-0.5" : ""}`}>
                                        {pullpushPending && "Still checking PullPush…"}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowResultsFilters(f => !f)}
                                    className="flex items-center gap-1.5 ml-auto text-[12px] text-[#818384] hover:text-[#d7dadc] transition-colors"
                                >
                                    Filters
                                    <svg aria-hidden="true" className={`w-3 h-3 transition-transform duration-200 ${showResultsFilters ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                    </svg>
                                </button>
                            </div>
                        )}
                        {!initialLoading && showResultsFilters && (
                            <div className="flex flex-wrap items-center gap-2 mb-4">
                                <DateRangeControl dateFrom={dateFrom} dateTo={dateTo} setDateFrom={setDateFrom} setDateTo={setDateTo} />
                                <div className="flex items-center gap-2">
                                    <span className="text-[11px] text-[#818384]">in</span>
                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#818384] text-sm font-medium select-none">r/</span>
                                        <input
                                            aria-label="Filter by subreddit"
                                            type="text"
                                            value={subreddit}
                                            onChange={(e) => setSubreddit(e.target.value.replace(/^r\//, ""))}
                                            placeholder="subreddit"
                                            className="w-[150px] bg-[#1a1a1b] border border-[#343536] rounded pl-8 pr-3 py-1 text-[16px] sm:text-[12px] text-white placeholder-[#818384] focus:outline-none focus:border-[#ff4500] transition-colors"
                                        />
                                    </div>
                                </div>
                                {/* w-full on mobile forces the two checkboxes onto
                                    their own shared line; sm+ keeps them inline. */}
                                <div className="flex items-center gap-3 w-full sm:w-auto sm:gap-2">
                                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={deletedOnly}
                                            onChange={(e) => setDeletedOnly(e.target.checked)}
                                            className="w-3.5 h-3.5 accent-[#ff4500] cursor-pointer"
                                        />
                                        <span className="text-[11px] text-[#818384]">Deleted only</span>
                                    </label>
                                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={nsfwOnly}
                                            onChange={(e) => setNsfwOnly(e.target.checked)}
                                            className="w-3.5 h-3.5 accent-[#ff4500] cursor-pointer"
                                        />
                                        <span className="text-[11px] text-[#818384]">NSFW only</span>
                                    </label>
                                </div>
                                <div className="w-full sm:w-auto sm:ml-auto flex items-center gap-2">
                                    <button onClick={applyFilters} disabled={initialLoading}
                                            className="ml-auto px-3 py-1 text-[12px] font-medium text-[#ff4500] hover:text-[#ff6a33] border border-[#343536] hover:border-[#ff4500] disabled:opacity-50 rounded-sm transition-colors">
                                        Apply
                                    </button>
                                    <button onClick={clearFilters} disabled={initialLoading}
                                            className="px-3 py-1 text-[12px] font-medium text-[#818384] hover:text-[#d7dadc] border border-[#343536] hover:border-[#818384] disabled:opacity-50 rounded-sm transition-colors">
                                        Clear
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* key remounts the card per user so stale stats never flash.
                            Skipped entirely for blocked accounts: it fetches live
                            archive counts, which would both fire a network request
                            for a name we never look up and print the real totals. */}
                        {!initialLoading && !searchBlocked && <UserSummary key={query} query={query} />}

                        {!initialLoading && query && <DownloadInfo key={query} username={query} />}

                        <div className="flex items-center border-b border-[#1c1c1d] mb-4">
                            <div className="flex flex-1">
                                {TABS.map((tab) => (
                                    <TabBtn key={tab}
                                            label={tab.charAt(0).toUpperCase() + tab.slice(1)}
                                            count={tab === "posts" ? posts.items.length : comments.items.length}
                                            countIsPlus={tab === "posts" ? posts.hasNext : comments.hasNext}
                                            active={activeTab === tab}
                                            onClick={() => setActiveTab(tab)} />
                                ))}
                            </div>
                            <div className="flex items-center gap-2 pb-2">
                                {!initialLoading && !active.loading && active.items.length > 0 && (
                                    <>
                                        <button onClick={() => active.goPrev(query)} disabled={active.page <= 1 || active.loading} aria-label="Previous page"
                                                className="flex items-center justify-center w-7 h-7 rounded-sm border border-[#343536] hover:border-[#818384] text-[#d7dadc] transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                                            <IconChevronLeft />
                                        </button>
                                        <span className="text-[11px] text-[#818384]">
                                            {active.loading ? <IconSpinner /> : `Page ${active.page}`}
                                        </span>
                                        <button onClick={() => active.goNext(query)} disabled={!active.hasNext || active.loading} aria-label="Next page"
                                                className="flex items-center justify-center w-7 h-7 rounded-sm border border-[#343536] hover:border-[#818384] text-[#d7dadc] transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                                            <IconChevronRight />
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>

                        {!initialLoading && (
                            <div className="flex items-center justify-between gap-3 mb-3">
                                <div className="flex items-center gap-2 flex-1 max-w-[300px]">
                                    <KeywordsInput keywords={keywords} setKeywords={setKeywords} onEnter={applyFilters} className="w-full" />
                                    <button onClick={applyFilters} disabled={initialLoading}
                                            className="flex-shrink-0 px-2 py-1 text-[11px] text-[#818384] hover:text-[#d7dadc] border border-[#343536] hover:border-[#818384] disabled:opacity-50 rounded transition-colors">
                                        Apply
                                    </button>
                                </div>
                                <select
                                    aria-label="Sort order"
                                    value={sortOrder}
                                    onChange={(e) => setSortOrder(e.target.value)}
                                    className="flex-shrink-0 text-[11px] text-[#818384] bg-[#1a1a1b] border border-[#343536] hover:border-[#818384] rounded px-2 py-1 transition-colors focus:outline-none focus:border-[#fe5301] cursor-pointer"
                                >
                                    <option value="desc">Newest</option>
                                    <option value="asc">Oldest</option>
                                    <option value="top">Top</option>
                                </select>
                            </div>
                        )}

                        {/* An empty page waits for PullPush rather than flashing "no results". */}
                        {initialLoading || active.loading || (active.pullpushPending && active.items.length === 0) ? (
                            <div className="flex items-center justify-center py-20 gap-3 text-[#818384]">
                                <IconSpinner />
                                <div className="flex flex-col">
                                    <span className="text-sm">Fetching from Arctic Shift + PullPush…</span>
                                    {(active.retrying || (initialLoading && (posts.retrying || comments.retrying))) && (
                                        <span className="text-xs">Still trying, the server is busy...</span>
                                    )}
                                </div>
                            </div>
                        ) : active.error ? (
                            <ErrorState message={active.error} onRetry={handleRetry} />
                        ) : active.allHidden ? (
                            <>
                                <p className="text-sm text-center py-16 text-[#818384]">Nothing to show on this page.</p>
                                {pagination}
                            </>
                        ) : active.items.length === 0 ? (
                            <EmptyState
                                tab={activeTab}
                                hasFilters={!!hasFilters}
                                query={query}
                                onSwitchTab={() => setActiveTab(activeTab === "posts" ? "comments" : "posts")}
                                onClearFilters={clearFilters}
                            />
                        ) : (
                            <>
                                <div className="flex flex-col gap-2">
                                    {[...active.items]
                                        .sort((a, b) =>
                                            sortOrder === "desc" ? b.created_utc - a.created_utc :
                                                sortOrder === "asc" ? a.created_utc - b.created_utc :
                                                    (b.score ?? 0) - (a.score ?? 0)
                                        )
                                        .map((item) => (
                                            <CardBoundary key={item.id}>
                                                {activeTab === "posts"
                                                    ? <PostCard post={item} />
                                                    : <CommentCard comment={item} />}
                                            </CardBoundary>
                                        ))}
                                </div>
                                {pagination}
                            </>
                        )}
                    </div>
                )}
            </main>

            {/* In normal flow (pinned by the flex column), not position: fixed.
                A fixed footer rides up with the on-screen keyboard on small
                phones and covers the username field (issue #14). */}
            {!searched && (
                <footer className="mt-8 py-2 bg-[#0d0d0d] border-t border-[#1c1c1d]" style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom))' }}>
                    <p className="text-[11px] text-[#3a3a3b] leading-relaxed text-center">
                        RedditOSINT is a free tool to search deleted Reddit posts, removed comments, and private Reddit accounts using open-source archives including{" "}
                        <a href="https://github.com/ArthurHeitmann/arctic_shift" target="_blank" rel="noopener noreferrer" className="text-[#3a3a3b] hover:underline transition-colors">Arctic Shift</a>
                        {" "}and{" "}
                        <a href="https://pullpush.io/" target="_blank" rel="noopener noreferrer" className="text-[#3a3a3b] hover:underline transition-colors">PullPush</a>.
                    </p>
                </footer>
            )}
        </div>
    );
}
