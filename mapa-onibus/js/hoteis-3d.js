/* Hotéis grandes de Foz do Iguaçu em modelo próprio detalhado (low-poly feito aqui no código, sem arquivo e sem licença de terceiros).
   Este arquivo só é baixado quando a vista chega perto de um dos hotéis (o carregador fica em js/marcos-foz.js) e cada hotel só
   é montado quando a câmera chega a ~3,5 km dele. Plantas dos prédios, piscinas e parques aquáticos vêm do OpenStreetMap
   (© colaboradores do OpenStreetMap, ODbL); alas com telhado, torres, letreiros, toboáguas e jardins são desenhados à mão
   conforme fotos e imagem aérea de cada hotel:
   - Mabu Thermas Grand Resort: torre branca de 13 andares, ala de 4 andares, prédio principal baixo, entrada com letreiro azul e
     chafariz, piscinas termais em cadeia com palmeiras e quiosques de palha, Blue Park (praia artificial com ondas, areia,
     guarda-sóis e toboáguas).
   - Bourbon Cataratas Convention & Spa Resort: prédio em Y de quatro andares com varandas brancas, torres de tijolo com o
     letreiro BOURBON e o vidro escuro da entrada, centro de convenções com cobertura de vidro, piscina redonda e chafariz.
   - Viale Cataratas: prédio em L de quatro andares, piscinas com a redonda elevada e letreiro VIALE.
   - Belmond Hotel das Cataratas: prédio colonial cor-de-rosa com telhas de barro, janelas brancas, a torre branca do relógio,
     piscina e quadra de tênis, dentro do Parque Nacional.
   - Wish Foz do Iguaçu (golfe): prédios rosados com telhado de barro, a torre branca de cúpula vermelha, piscina com tendas
     brancas e as vilas.
   - Recanto Cataratas Thermas: prédio principal de sete andares com fileira de telhadinhos marrons e átrio de vidro, alas com
     telhados marrons, piscina com ilha e quiosque, centro de convenções.
   - Vivaz Cataratas (ex-Panorama, ao lado do Aquamania): prédio em meia-lua, piscina redonda e o parque aquático Aquamania.
   - Rafain Palace Hotel & Convention: prédio branco de faixas, pavilhões de convenção, piscina com brinquedo aquático e o
     arco da entrada com a coluna vermelha e o letreiro RAFAIN.
   - Nadai Confort, Wyndham Golden Foz Suítes (torre branca com faixa vermelha e letreiro verde) e Viale Tower (torre de vidro
     de 70 m com o skybar iluminado no topo), no centro.
   À noite acendem janelas, letreiros, postes e as piscinas. Prédios genéricos e árvores ilustrativas de dentro dos lotes saem
   (ids e polígonos gerados por data/gen_hoteis.py). Para desligar: ?hoteis=0 na URL. */
(function () {
  'use strict';
  if (/[?&]hoteis=0\b/.test(location.search) || window.__HOTEIS_3D__) return;
  const MIN_Z = 13.5, LONGE_M = 3500, DEG = Math.PI / 180;
  const S = { montados: 0, tris: 0, desenhados: 0, ms: 0, escondidos: 0, erro: null, porHotel: {} };
  window.__HOTEIS_3D__ = S;
  // gerado por data/gen_hoteis.py: ids de prédios genéricos a esconder, lotes (lon/lat) sem árvores e polígonos do OSM em metros
  const DADOS = {"esconder":[312,2456,2727,3680,4290,5649,5794,7184,8652,9258,9984,10041,10055,13093,13285,13668,16101,16511,16633,18234,21790,22366,22586,22936,23880,24089,24543,26748,28239,29155,29262,30099,30725,32090,33870,35262,36439,36937,37292,38163,39195,39294,40607,41443,42148,42404,43877,45528,45537,48001,48915,49559,49707,50612,51933,52878,52920,53039,53344,53827,54371,54464,55019,55868,56355,56846,57337,59965,60296,62385,62737,63389,64153,64234,64959,65093,67039,67047,67375,69312,70436,70819,71838,72305,73187,73346,73796,74435,75370,76752,77404,78618,79059,80670,81500,82180,83653,84374,85863,86134,87531,88690,90234,90571,90699,91581,93952,94237,94263,96387,96630,97644,97774,98496,98972,99315,100333,101614,102521,104173,104724,104774,105479,106487,106902,108231,109876,109959,111302,112068,113469,114813,114979,115656,116004,117132,117778,118255,118380,119187,119782,119804,119977,120311,121656,122162,122678,123715,124007,124035,124186,124429,124493,125211,126557,127491,127533,127982,128137,128247,128471,128663,128969,129073,129093,130338,130397,131629,132314,132455,133611,136323,136469,136475,136881,136975,140027,141626,141769,142056,142178,142486,143700,144578,145332,149196,149614,150652,150717,151260,151330,151474,151520,151687,151840,151986,152236,153076,153510,154645,154980,155202,155499,156195,156564,157210,157364,157843,158205,158545,158565,160459,160683,163858,164199,165335,166345,166551,166563,166759,168031,169112,169606,169809,170253,170326,172185,173167,173177,175008,176473,176481,177913],"lotes":[[[[-54.555675,-25.568551],[-54.555695,-25.568557],[-54.556392,-25.568213],[-54.556492,-25.566974],[-54.556253,-25.566949],[-54.556197,-25.566796],[-54.556067,-25.566835],[-54.556057,-25.566805],[-54.556015,-25.566817],[-54.555996,-25.566751],[-54.555558,-25.566876],[-54.555197,-25.566838],[-54.554799,-25.566187],[-54.554299,-25.566122],[-54.554214,-25.566032],[-54.5541,-25.566095],[-54.553903,-25.56607],[-54.552727,-25.56625],[-54.552757,-25.567336],[-54.553903,-25.56729],[-54.554151,-25.567743],[-54.554306,-25.567925],[-54.554332,-25.568028],[-54.554379,-25.56814],[-54.554445,-25.568248],[-54.554606,-25.568308],[-54.554639,-25.568243],[-54.554898,-25.56833],[-54.555265,-25.568435],[-54.554938,-25.568373],[-54.554875,-25.568649],[-54.555621,-25.568788],[-54.555675,-25.568551]]],[[[-54.561001,-25.560319],[-54.561449,-25.559957],[-54.561445,-25.559954],[-54.561642,-25.559991],[-54.561744,-25.559587],[-54.560903,-25.559343],[-54.560875,-25.559436],[-54.560802,-25.55937],[-54.560105,-25.559433],[-54.559706,-25.559686],[-54.559731,-25.559808],[-54.559671,-25.559775],[-54.559472,-25.560099],[-54.559828,-25.560274],[-54.559856,-25.56041],[-54.560011,-25.560635],[-54.560008,-25.56083],[-54.560347,-25.560823],[-54.560349,-25.560749],[-54.560603,-25.560726],[-54.561001,-25.560319]]],[[[-54.562508,-25.561379],[-54.562544,-25.561323],[-54.5625,-25.5613],[-54.562464,-25.560958],[-54.562821,-25.560946],[-54.562835,-25.560683],[-54.561864,-25.560645],[-54.561846,-25.560672],[-54.562205,-25.56082],[-54.561997,-25.560862],[-54.561748,-25.561359],[-54.561765,-25.5615],[-54.561638,-25.561692],[-54.561842,-25.561791],[-54.56186,-25.561762],[-54.5621,-25.561748],[-54.562514,-25.561435],[-54.562508,-25.561379]]],[[[-54.562528,-25.561566],[-54.562303,-25.561735],[-54.562544,-25.561721],[-54.562528,-25.561566]]],[[[-54.437721,-25.684421],[-54.437728,-25.684421],[-54.437752,-25.684678],[-54.438201,-25.68513],[-54.438265,-25.68513],[-54.438268,-25.685158],[-54.438629,-25.68513],[-54.439048,-25.68513],[-54.438998,-25.683638],[-54.4385,-25.683023],[-54.437902,-25.68305],[-54.437653,-25.683638],[-54.437721,-25.684421]]],[[[-54.518288,-25.581257],[-54.518499,-25.581015],[-54.518274,-25.580853],[-54.518082,-25.58105],[-54.518065,-25.581005],[-54.518037,-25.581001],[-54.518013,-25.58098],[-54.517731,-25.581054],[-54.517824,-25.581323],[-54.518146,-25.581224],[-54.518112,-25.581132],[-54.518288,-25.581257]]],[[[-54.517814,-25.580752],[-54.518057,-25.580875],[-54.518137,-25.580774],[-54.518214,-25.580663],[-54.518268,-25.580604],[-54.518032,-25.580487],[-54.518009,-25.58049],[-54.517985,-25.580482],[-54.517814,-25.580752]]],[[[-54.518435,-25.580609],[-54.518417,-25.580617],[-54.518264,-25.580831],[-54.518553,-25.580983],[-54.518709,-25.580752],[-54.518435,-25.580609]]],[[[-54.518592,-25.581017],[-54.518871,-25.581155],[-54.519012,-25.580921],[-54.51875,-25.580792],[-54.518592,-25.581017]]],[[[-54.519017,-25.580404],[-54.519205,-25.580254],[-54.519265,-25.5802],[-54.519082,-25.580043],[-54.518836,-25.580246],[-54.518872,-25.580277],[-54.518667,-25.580254],[-54.518631,-25.580569],[-54.51874,-25.580577],[-54.518926,-25.580468],[-54.518937,-25.580334],[-54.519017,-25.580404]]],[[[-54.520397,-25.58088],[-54.520447,-25.580867],[-54.520432,-25.580845],[-54.520316,-25.580722],[-54.520204,-25.580554],[-54.520143,-25.580362],[-54.520099,-25.58015],[-54.520036,-25.580039],[-54.519956,-25.579919],[-54.519922,-25.579845],[-54.519848,-25.579798],[-54.519782,-25.579873],[-54.51931,-25.580299],[-54.519302,-25.580319],[-54.519302,-25.580566],[-54.519277,-25.580556],[-54.519174,-25.580667],[-54.51925,-25.580721],[-54.519225,-25.580761],[-54.519302,-25.5808],[-54.519302,-25.580997],[-54.51958,-25.58107],[-54.519592,-25.581101],[-54.51965,-25.581088],[-54.51976,-25.581116],[-54.519995,-25.58105],[-54.520397,-25.58096],[-54.520397,-25.58088]]],[[[-54.519743,-25.579623],[-54.51955,-25.57956],[-54.519431,-25.579824],[-54.519509,-25.579849],[-54.51949,-25.579891],[-54.519419,-25.579826],[-54.519198,-25.580039],[-54.519315,-25.580155],[-54.519702,-25.579805],[-54.519798,-25.579694],[-54.519743,-25.579623]]],[[[-54.520227,-25.5811],[-54.520023,-25.581146],[-54.519953,-25.581166],[-54.519999,-25.581178],[-54.520227,-25.5811]]],[[[-54.520397,-25.5805],[-54.520213,-25.580166],[-54.52025,-25.580341],[-54.520306,-25.580516],[-54.520397,-25.580652],[-54.520397,-25.5805]]],[[[-54.54814,-25.512537],[-54.548599,-25.512433],[-54.549147,-25.512071],[-54.548798,-25.511122],[-54.5483,-25.510941],[-54.547653,-25.511438],[-54.547305,-25.512071],[-54.547454,-25.512523],[-54.547506,-25.512528],[-54.547211,-25.512814],[-54.547658,-25.51319],[-54.547731,-25.513119],[-54.547867,-25.513233],[-54.547967,-25.513137],[-54.54809,-25.513241],[-54.548368,-25.512972],[-54.548245,-25.512868],[-54.548346,-25.51277],[-54.5481,-25.512564],[-54.54814,-25.512537]]],[[[-54.527417,-25.583544],[-54.527948,-25.583276],[-54.528154,-25.583064],[-54.528408,-25.58294],[-54.528482,-25.582786],[-54.52848,-25.582948],[-54.528516,-25.583109],[-54.528861,-25.58301],[-54.528858,-25.582976],[-54.52893,-25.583013],[-54.529428,-25.582923],[-54.529579,-25.582649],[-54.529618,-25.582681],[-54.529802,-25.582486],[-54.529735,-25.582366],[-54.529777,-25.58229],[-54.529329,-25.581973],[-54.528532,-25.582109],[-54.528492,-25.582652],[-54.528002,-25.581951],[-54.527837,-25.58199],[-54.527578,-25.582076],[-54.527269,-25.582213],[-54.526956,-25.58239],[-54.527417,-25.583544]]],[[[-54.538996,-25.501768],[-54.538966,-25.501079],[-54.539089,-25.500839],[-54.538952,-25.500767],[-54.53895,-25.500731],[-54.538403,-25.500686],[-54.538158,-25.501198],[-54.538087,-25.501173],[-54.537862,-25.501571],[-54.53796,-25.501612],[-54.537905,-25.501726],[-54.538037,-25.501996],[-54.538251,-25.502089],[-54.538738,-25.501941],[-54.538812,-25.501973],[-54.538798,-25.501999],[-54.539055,-25.502109],[-54.5391,-25.502023],[-54.539596,-25.502229],[-54.539603,-25.502186],[-54.539882,-25.50167],[-54.539805,-25.501638],[-54.540121,-25.501075],[-54.539651,-25.50086],[-54.539607,-25.500939],[-54.539481,-25.500885],[-54.539025,-25.501742],[-54.539006,-25.501772],[-54.538996,-25.501768]]],[[[-54.540003,-25.502467],[-54.540482,-25.501537],[-54.540152,-25.501398],[-54.539701,-25.50223],[-54.539675,-25.502254],[-54.539637,-25.502256],[-54.539612,-25.502303],[-54.540003,-25.502467]]],[[[-54.581412,-25.534795],[-54.581392,-25.53446],[-54.581333,-25.534463],[-54.581328,-25.534388],[-54.580769,-25.534414],[-54.580776,-25.53454],[-54.581257,-25.534517],[-54.581273,-25.534801],[-54.581412,-25.534795]]],[[[-54.589439,-25.538259],[-54.588872,-25.538268],[-54.588888,-25.538854],[-54.589474,-25.538832],[-54.589439,-25.538259]]],[[[-54.586106,-25.547205],[-54.58583,-25.547209],[-54.585833,-25.547392],[-54.585914,-25.547391],[-54.585914,-25.54743],[-54.586043,-25.547428],[-54.586042,-25.547389],[-54.586109,-25.547388],[-54.586106,-25.547205]]]],"geo":{"mabu":{"principal":[[[-166.1,-108.2],[-153.7,-122.1],[-111.2,-84.5],[-62.3,-99.3],[-56.7,-81.3],[-103.8,-66.6],[-102.4,-61.9],[-98.4,-63.3],[-94.5,-51.1],[-87.5,-53.5],[-78.7,-25.5],[-65.5,-18.7],[-62.3,-19.9],[-62.1,-23.1],[-61.2,-26.9],[-58.9,-29.7],[-55.0,-31.0],[-52.5,-31.0],[-50.3,-30.3],[-46.7,-28.3],[-44.5,-25.3],[-42.6,-19.6],[-39.8,-20.5],[-35.1,-5.8],[-58.3,1.8],[-60.1,-4.0],[-63.8,-2.8],[-58.5,14.5],[-146.1,42.0],[-147.9,34.8],[-152.4,36.2],[-153.5,32.7],[-166.6,37.1],[-171.2,23.2],[-158.0,18.5],[-158.6,16.5],[-153.9,14.8],[-162.6,-10.5],[-166.4,-9.3],[-169.8,-19.6],[-166.0,-20.9],[-171.0,-35.7],[-131.8,-48.1],[-131.1,-51.7],[-154.8,-56.5],[-151.8,-71.3],[-127.6,-65.8],[-124.4,-69.9]]],"sul":[[[-111.8,-149.8],[-107.9,-168.5],[-44.7,-155.5],[-48.6,-136.8]]],"torre":[[[-15.7,43.4],[33.1,100.1],[36.8,116.7],[29.9,121.3],[-31.2,50.4],[-22.7,43.1],[-19.6,46.7]]],"ala":[[[97.2,86.3],[100.9,102.8],[36.8,116.7],[33.1,100.1]]],"piscinas":[[[6.4,-29.5],[3.4,-32.9],[4.0,-34.9],[5.7,-37.3],[6.3,-40.9],[5.9,-44.9],[3.6,-46.0],[-3.6,-44.9],[-5.8,-48.5],[-3.3,-51.9],[-3.4,-57.9],[-7.2,-69.8],[-8.5,-76.8],[-11.5,-83.7],[-14.3,-87.6],[-15.1,-93.3],[-14.2,-99.6],[-7.6,-114.8],[1.3,-111.1],[6.7,-101.4],[11.1,-89.7],[13.7,-78.5],[13.4,-73.4],[11.3,-67.0],[11.0,-60.8],[12.6,-54.7],[14.8,-50.4],[15.3,-43.2],[14.5,-37.8],[11.0,-33.3]],[[-65.1,-51.9],[-59.0,-53.3],[-57.4,-51.7],[-54.4,-52.3],[-52.8,-51.3],[-51.6,-53.0],[-53.4,-55.2],[-54.0,-57.5],[-53.6,-59.8],[-52.3,-61.7],[-50.3,-62.9],[-48.0,-63.3],[-45.7,-62.7],[-43.9,-61.2],[-42.9,-59.1],[-42.8,-56.7],[-43.7,-54.6],[-45.2,-53.0],[-47.3,-52.0],[-49.6,-51.8],[-50.8,-50.4],[-49.1,-43.3],[-47.6,-43.0],[-48.2,-40.6],[-51.5,-40.2],[-53.3,-38.2],[-50.8,-36.8],[-48.5,-34.5],[-48.1,-30.8],[-52.2,-32.1],[-55.3,-32.2],[-59.3,-31.1],[-61.0,-37.3],[-54.9,-38.8],[-55.7,-41.5],[-61.5,-40.0]],[[-77.3,-70.7],[-75.1,-72.9],[-72.0,-73.4],[-69.2,-72.0],[-67.8,-69.2],[-68.3,-66.1],[-70.5,-63.9],[-73.6,-63.5],[-76.4,-64.9],[-77.8,-67.7]]]},"bourbon":{"hotel":[[[91.5,-29.8],[113.6,-30.4],[113.0,18.3],[165.3,46.7],[151.3,71.9],[100.1,40.8],[20.4,79.9],[2.6,49.5],[16.6,42.4],[33.9,48.9],[86.7,18.9],[90.4,13.0]]],"conv":[[[1.0,60.1],[10.3,76.5],[20.4,79.9],[26.1,77.1],[36.8,80.1],[25.7,120.3],[-47.6,97.0],[-39.9,63.3],[-19.4,67.6],[-13.0,65.0],[-11.8,66.7]]],"piscinas":[[[79.0,96.2],[74.1,95.7],[68.4,92.2],[65.8,87.5],[65.4,83.1],[67.7,77.0],[73.2,72.9],[79.8,72.2],[86.6,75.8],[90.2,81.1],[88.5,88.7],[85.6,94.8]]]},"viale":{"hotel":[[[-159.0,-25.0],[-158.1,-44.5],[-121.5,-45.8],[-102.9,-78.7],[-128.1,-92.9],[-119.9,-107.3],[-94.7,-93.2],[-89.6,-89.9],[-62.6,-136.0],[-51.0,-129.9],[-105.0,-39.6],[-113.7,-43.0],[-113.3,-35.5],[-83.0,-21.7]]]},"belmond":{"principal":[[[-27.2,-65.4],[-31.6,-117.4],[17.8,-121.5],[22.0,-72.2],[33.2,-73.1],[34.5,-57.4],[-17.0,-53.1],[-14.9,-28.6],[-2.9,-29.6],[-1.6,-14.7],[-13.8,-13.7],[-11.8,10.2],[40.3,5.9],[41.5,20.0],[13.2,22.4],[16.9,66.4],[37.9,64.7],[37.4,59.0],[52.9,57.7],[55.7,91.0],[40.8,92.3],[40.3,86.2],[19.2,88.0],[19.7,93.8],[4.0,95.1],[1.1,61.0],[4.8,60.7],[1.6,22.7],[-10.2,23.7],[-9.9,27.8],[-31.8,29.6],[-39.7,-64.4]]],"anexo":[[[42.5,-10.5],[41.3,-27.2],[59.9,-28.5],[59.1,-39.2],[72.6,-40.2],[75.0,-6.9],[60.8,-5.9],[60.4,-11.8]]],"piscinas":[[[53.0,23.5],[50.8,22.4],[50.1,20.8],[50.4,18.8],[59.7,-0.4],[61.8,-1.4],[64.0,-1.7],[65.6,-0.7],[66.1,0.7],[66.3,8.9],[65.8,20.9],[64.1,21.6]]]},"wish":{"predios":[[[-8.2,51.9],[-25.0,56.2],[-38.8,20.2],[-20.3,13.8]],[[-29.0,7.8],[-35.1,-10.5],[-32.1,-11.9],[-35.1,-21.9],[-22.3,-25.2],[-19.3,-15.2],[-14.9,-16.6],[-8.5,3.2]],[[-63.0,-23.2],[-67.4,-36.6],[-59.6,-38.9],[-60.0,-42.3],[-34.1,-51.3],[-28.4,-30.9],[-53.2,-22.6],[-54.6,-25.9]],[[-18.9,-24.6],[-22.3,-34.2],[0.6,-39.6],[0.2,-43.6],[7.6,-44.6],[39.6,-26.6],[37.5,-22.9],[44.2,-17.5],[40.9,-13.5],[33.8,-16.9],[8.2,-31.1]],[[-0.5,92.0],[-5.8,84.3],[0.9,72.0],[19.0,78.3],[11.6,96.3]],[[-27.7,-40.6],[-30.7,-50.6],[-22.3,-52.6],[-23.3,-55.0],[-18.3,-56.6],[-17.3,-53.3],[6.9,-59.3],[10.3,-49.6]],[[1.2,15.2],[-5.5,2.8],[2.9,-1.2],[9.3,12.2]]],"vilas":[[[21.1,58.9],[35.2,43.2],[42.2,50.9],[28.1,65.9]],[[62.2,42.4],[49.0,30.0],[64.5,15.0],[78.0,28.0]],[[82.6,18.5],[84.3,-3.5],[100.7,-2.2],[98.4,20.5]],[[107.8,-29.9],[117.2,-45.3],[135.7,-34.6],[126.0,-19.5]],[[93.3,-40.3],[77.2,-48.9],[85.6,-64.3],[102.7,-55.0]],[[129.0,-58.0],[142.8,-75.3],[157.2,-64.0],[142.4,-47.3]],[[169.3,-59.3],[163.6,-76.3],[184.5,-83.3],[190.2,-65.3]],[[169.0,-4.5],[151.8,-13.9],[164.3,-34.9],[181.1,-25.6]]],"piscinas":[[[6.8,-1.0],[2.4,-3.0],[-0.1,-7.7],[-0.4,-13.7],[2.4,-17.6],[7.5,-16.2],[10.6,-17.1],[13.0,-21.0],[18.3,-19.5],[21.0,-15.4],[20.6,-10.3],[17.7,-4.4],[13.8,-1.6]]]},"recanto":{"conv":[[[12.5,-107.5],[22.7,-118.3],[10.3,-129.8],[31.4,-152.3],[43.8,-140.8],[53.8,-151.4],[67.4,-138.8],[74.8,-146.6],[112.4,-111.8],[78.3,-75.5],[75.1,-78.5],[60.6,-63.0]]],"principal":[[[-14.9,-45.4],[29.5,-77.8],[42.2,-60.7],[-2.3,-28.3]]]},"vivaz":{"hotel":[[[-58.5,-24.8],[-48.8,-16.2],[-35.9,-9.8],[-24.0,-9.8],[-15.4,-11.9],[-15.4,-16.2],[4.0,-29.0],[11.5,-24.8],[18.0,-30.1],[22.3,-37.6],[24.5,-45.1],[24.5,-54.7],[23.4,-65.4],[47.1,-72.9],[49.2,-62.2],[49.2,-47.2],[48.2,-35.5],[40.6,-21.6],[29.9,-8.7],[15.8,0.9],[19.1,6.3],[4.0,17.0],[-0.3,8.4],[-24.0,13.8],[-36.9,12.7],[-54.2,7.3],[-64.9,-0.2],[-70.3,-10.9]]],"piscinas":[[[-25.1,-46.3],[-23.8,-49.1],[-21.7,-51.4],[-19.0,-52.9],[-15.9,-53.5],[-12.8,-53.0],[-10.1,-51.6],[-7.9,-49.4],[-6.5,-46.7],[-6.0,-43.6],[-6.6,-40.6],[-8.1,-37.9],[-10.3,-35.9],[-12.9,-34.6],[-15.8,-34.2],[-18.7,-34.7],[-21.3,-36.0],[-23.4,-38.0],[-24.8,-40.6],[-25.4,-43.4]]],"parque":[[[108.7,45.0],[57.6,-35.7],[67.2,-57.7],[91.8,-70.9],[112.4,-94.3],[158.7,-120.0],[203.0,2.0],[148.2,30.0]]]},"rafain":{"hotel":[[[13.2,-49.4],[74.6,-20.5],[107.5,-5.5],[89.3,29.9],[60.1,18.6],[68.2,2.0],[57.4,-2.8],[52.5,6.3],[46.6,3.1],[10.5,78.5],[-2.4,71.0],[37.4,-14.6],[5.2,-32.8]]],"conv":[[[-105.9,44.8],[-75.1,-15.6],[-36.8,3.7],[-67.6,64.1]],[[-57.4,-74.0],[-8.4,-51.6],[-32.9,1.2],[-81.9,-21.3]],[[-98.4,-100.3],[-68.2,-86.4],[-112.0,7.5],[-142.2,-6.4]]],"passarela":[[[-5.4,-32.4],[-50.7,61.4],[-58.9,57.5],[-13.6,-36.3]]],"apoio":[[[-14.0,-37.7],[-3.1,-60.7],[13.6,-52.8],[4.3,-33.3],[-3.0,-36.7],[-4.6,-33.3]]]},"nadai":{"hotel":[[[3.8,-15.8],[5.5,15.7],[53.8,13.2],[54.5,26.5],[2.3,29.2],[1.6,17.5],[-4.4,17.8],[-6.1,-15.2]]]},"wyndham":{"hotel":[[[-29.4,-29.3],[25.4,-31.5],[26.9,29.2],[-26.1,30.1]]]},"vialetower":{"hotel":[[[-12.9,-8.9],[-6.2,-9.0],[-6.3,-13.3],[2.6,-13.4],[2.7,-9.1],[10.8,-9.2],[11.0,7.0],[-12.6,7.4]]]}}};
  let map = null;

  /* ---------- construtor de malha (flat shading): pos(3) normal(3) cor(3) emissivo(1); emissivo < 0 = translúcido ---------- */
  function Malha() { this.v = []; this.e = 0; }
  const M = Malha.prototype;
  M.tri = function (a, b, c, cor, em) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const e = em == null ? this.e : em;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, cor[0], cor[1], cor[2], e);
  };
  M.quad = function (a, b, c, d, cor, em) { this.tri(a, b, c, cor, em); this.tri(a, c, d, cor, em); };
  const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  M.caixa = function (cx, cy, z0, w, d, h, cor, ang, k, corTopo, semBase) {
    ang = ang || 0; k = k == null ? 1 : k;
    const P = (sx, sy, z, f) => { const r = rot(sx * w / 2 * f, sy * d / 2 * f, ang); return [cx + r[0], cy + r[1], z]; };
    const b = [P(-1, -1, z0, 1), P(1, -1, z0, 1), P(1, 1, z0, 1), P(-1, 1, z0, 1)], t = [P(-1, -1, z0 + h, k), P(1, -1, z0 + h, k), P(1, 1, z0 + h, k), P(-1, 1, z0 + h, k)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[i], b[j], t[j], t[i], cor); }
    this.quad(t[0], t[1], t[2], t[3], corTopo || cor);
  };
  M.piramide = function (cx, cy, z0, w, d, h, cor, ang) {
    const P = (sx, sy) => { const r = rot(sx * w / 2, sy * d / 2, ang || 0); return [cx + r[0], cy + r[1], z0]; };
    const b = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], t = [cx, cy, z0 + h];
    for (let i = 0; i < 4; i++) this.tri(b[i], b[(i + 1) % 4], t, cor);
  };
  M.cilindro = function (cx, cy, z0, r0, r1, h, n, cor, tampa) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI;
      const b0 = [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, z0], b1 = [cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0, z0];
      const t0 = [cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1, z0 + h], t1 = [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, z0 + h];
      if (r1 > 0.001) this.quad(b0, b1, t1, t0, cor); else this.tri(b0, b1, t0, cor);
      if (tampa && r1 > 0.001) this.tri(t0, t1, [cx, cy, z0 + h], tampa);
    }
  };
  M.cupula = function (cx, cy, z0, r, f, n, m, cor, em) {
    const P = (i, j) => { const a = i / n * 2 * Math.PI, e = j / m * Math.PI / 2; return [cx + Math.cos(a) * Math.cos(e) * r, cy + Math.sin(a) * Math.cos(e) * r, z0 + Math.sin(e) * r * f]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      if (j === m - 1) this.tri(P(i, j), P(i + 1, j), P(i, j + 1), cor, em);
      else this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), cor, em);
    }
  };
  // elipsoide inteiro (rx, ry, rz), girado em z por ang
  M.ovo = function (cx, cy, cz, rx, ry, rz, n, m, cor, ang) {
    const P = (i, j) => { const a = i / n * 2 * Math.PI, e = -Math.PI / 2 + j / m * Math.PI; const r = rot(Math.cos(a) * Math.cos(e) * rx, Math.sin(a) * Math.cos(e) * ry, ang || 0); return [cx + r[0], cy + r[1], cz + Math.sin(e) * rz]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      if (j === 0) this.tri(P(i, 0), P(i + 1, 1), P(i, 1), cor);
      else if (j === m - 1) this.tri(P(i, j), P(i + 1, j), P(i, j + 1), cor);
      else this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), cor);
    }
  };
  // barra de seção quadrada entre dois pontos 3D (sem tampas)
  M.barra = function (p, q, t, cor) {
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz) || 1, d = [dx / l, dy / l, dz / l];
    let a = Math.abs(d[2]) < 0.9 ? [-d[1], d[0], 0] : [1, 0, 0]; let la = Math.hypot(a[0], a[1], a[2]); a = [a[0] / la, a[1] / la, a[2] / la];
    const b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]], h = t / 2;
    const O = [[h, h], [-h, h], [-h, -h], [h, -h]].map(([i, j]) => [a[0] * i + b[0] * j, a[1] * i + b[1] * j, a[2] * i + b[2] * j]);
    for (let i = 0; i < 4; i++) { const o = O[i], o2 = O[(i + 1) % 4];
      this.quad([p[0] + o[0], p[1] + o[1], p[2] + o[2]], [p[0] + o2[0], p[1] + o2[1], p[2] + o2[2]], [q[0] + o2[0], q[1] + o2[1], q[2] + o2[2]], [q[0] + o[0], q[1] + o[1], q[2] + o[2]], cor); }
  };
  // elipse plana (chão: água, areia, piso)
  M.elipse = function (cx, cy, z, rx, ry, ang, n, cor, em) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI, p0 = rot(Math.cos(a0) * rx, Math.sin(a0) * ry, ang), p1 = rot(Math.cos(a1) * rx, Math.sin(a1) * ry, ang);
      this.tri([cx, cy, z], [cx + p0[0], cy + p0[1], z], [cx + p1[0], cy + p1[1], z], cor, em);
    }
  };
  // telhado chinês: quatro águas côncavas, cumeeira e pontas levantadas (nt x ns quadrados por água)
  M.telhado = function (cx, cy, z0, w, d, h, lev, cor, ang, ouro, nt, ns) {
    nt = nt || 6; ns = ns || 4; ang = ang || 0;
    const P = (x, y, z) => { const r = rot(x, y, ang); return [cx + r[0], cy + r[1], z0 + z]; };
    const rw = Math.max(0, w / 2 - d / 2) * 0.9;   // meia cumeeira
    const C = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], R = [[-rw, 0], [rw, 0], [rw, 0], [-rw, 0]];
    const lados = [[0, 1], [1, 2], [2, 3], [3, 0]];
    for (const [ia, ib] of lados) {
      const pt = (t, s) => {
        const ex = C[ia][0] + (C[ib][0] - C[ia][0]) * t, ey = C[ia][1] + (C[ib][1] - C[ia][1]) * t;
        const rx = R[ia][0] + (R[ib][0] - R[ia][0]) * t, ry = R[ia][1] + (R[ib][1] - R[ia][1]) * t;
        const ze = lev * Math.pow(Math.abs(2 * t - 1), 2.6);
        return P(ex + (rx - ex) * s, ey + (ry - ey) * s, ze * (1 - s) * (1 - s) + h * Math.pow(s, 1.55));
      };
      for (let i = 0; i < nt; i++) for (let j = 0; j < ns; j++) this.quad(pt(i / nt, j / ns), pt((i + 1) / nt, j / ns), pt((i + 1) / nt, (j + 1) / ns), pt(i / nt, (j + 1) / ns), cor);
      if (ouro) { const a = pt(0, 0), b = pt(0, 1); this.barra(a, b, Math.max(0.25, w * 0.012), ouro); }   // espigão dourado na quina
    }
    if (ouro) {
      this.barra(P(-rw - 0.3, 0, h + 0.2), P(rw + 0.3, 0, h + 0.2), Math.max(0.45, w * 0.022), ouro);   // cumeeira
      for (const sx of [-1, 1]) { const b = P(sx * (rw + 0.3), 0, h + 0.2); this.cilindro(b[0], b[1], b[2], w * 0.02 + 0.15, 0.05, w * 0.05 + 0.6, 5, ouro); }
      for (const c of C) { const p = P(c[0], c[1], lev); this.cilindro(p[0], p[1], p[2] - 0.1, 0.22, 0.02, 0.9, 4, ouro); }
    }
  };
  // gira e desloca os vértices de i0 em diante
  M.gira = function (i0, ang, dx, dy) {
    const c = Math.cos(ang), s = Math.sin(ang), v = this.v;
    for (let i = i0 * 10; i < v.length; i += 10) {
      const x = v[i], y = v[i + 1], nx = v[i + 3], ny = v[i + 4];
      v[i] = x * c - y * s + dx; v[i + 1] = x * s + y * c + dy; v[i + 3] = nx * c - ny * s; v[i + 4] = nx * s + ny * c;
    }
  };
  M.n = function () { return this.v.length / 10; };
  M.escala = function (i0, k, cx, cy) { const v = this.v; for (let i = i0 * 10; i < v.length; i += 10) { v[i] = cx + (v[i] - cx) * k; v[i + 1] = cy + (v[i + 1] - cy) * k; v[i + 2] *= k; } };

  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const rnd = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const dentro = (pol, x, y) => { let d = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) { const [xi, yi] = pol[i], [xj, yj] = pol[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d; } return d; };
  const distSeg = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
  const distLinha = (x, y, L) => { let m = 1e9; for (let i = 0; i + 1 < L.length; i++) m = Math.min(m, distSeg(x, y, L[i], L[i + 1])); return m; };
  const pares = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };

  /* ---------- letreiro em fonte de pixels 5x7 (caixinhas em relevo), centrado em (cx, cy), avançando em (ex, ey), frente (nx, ny) ---------- */
  const FONTE = { A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
    E: [31, 16, 16, 30, 16, 16, 31], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], N: [17, 25, 21, 19, 17, 17, 17],
    P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30],
    O: [14, 17, 17, 17, 17, 17, 14], L: [16, 16, 16, 16, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], J: [7, 2, 2, 2, 2, 18, 12], G: [14, 17, 16, 19, 17, 17, 15], M: [17, 27, 21, 21, 17, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4],
    T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4] };
  function letreiro(g, txt, cx, cy, z0, px, ex, ey, nx, ny, cor, em) {
    const W = txt.length * 6 - 1, ang = Math.atan2(ey, ex);
    for (let k = 0; k < txt.length; k++) {
      const F = FONTE[txt[k]]; if (!F) continue;
      for (let r = 0; r < 7; r++) {
        let c = 0;
        while (c < 5) {
          if (!(F[r] & (16 >> c))) { c++; continue; }
          let c2 = c; while (c2 + 1 < 5 && (F[r] & (16 >> (c2 + 1)))) c2++;
          const u = (k * 6 + (c + c2 + 1) / 2 - W / 2) * px;
          g.caixa(cx + ex * u + nx * 0.08, cy + ey * u + ny * 0.08, z0 + (6 - r) * px, (c2 - c + 1) * px, 0.16, px, cor, ang, 1, null);
          c = c2 + 1;
        }
      }
    }
    if (em) { /* emissivo aplicado pelo chamador via g.e */ }
  }

  /* ---------- peças comuns ---------- */
  const VERDES = ['#2f6b2a', '#3b7a30', '#28602b', '#4a8a36', '#356f2e', '#1f5a28', '#55923a'].map(hex);
  function arvore(g, x, y, h, R, r, flor) {
    const cor = flor ? hex(flor) : VERDES[Math.floor(r() * VERDES.length)], cor2 = flor ? cor.map((c) => c * 0.82) : VERDES[Math.floor(r() * VERDES.length)];
    g.cilindro(x, y, 0, 0.36, 0.28, h * 0.6, 4, hex('#5b4330'));
    const rz = (h * 0.62) / 2, zc = h - rz;   // copa redonda (mata atlântica), às vezes com uma segunda copa ao lado
    g.ovo(x, y, zc, R, R * (0.85 + r() * 0.3), rz, 5, 3, cor, r() * 3);
    if (r() < 0.22) { const a = r() * 6.3, d = R * 0.7; g.ovo(x + Math.cos(a) * d, y + Math.sin(a) * d, zc - rz * 0.35, R * 0.65, R * 0.65, rz * 0.7, 5, 3, cor2); }
  }
  function palmeira(g, x, y, h, r) {
    g.cilindro(x, y, 0, 0.3, 0.2, h, 5, hex('#7a6a4f'));
    const verde = hex('#3f8a32');
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + r(); const p = [x, y, h], q = [x + Math.cos(a) * 3.6, y + Math.sin(a) * 3.6, h - 1.4];
      const s = [-Math.sin(a) * 0.6, Math.cos(a) * 0.6]; g.tri([p[0] + s[0], p[1] + s[1], p[2]], [p[0] - s[0], p[1] - s[1], p[2]], q, verde); }
    g.ovo(x, y, h - 0.2, 0.45, 0.45, 0.7, 5, 3, hex('#4f6b2a'));
  }

  Object.assign(FONTE, { W: [17, 17, 17, 21, 21, 21, 10], K: [17, 18, 20, 24, 20, 18, 17], X: [17, 17, 10, 4, 10, 17, 17], Z: [31, 1, 2, 4, 8, 16, 31], M: FONTE.M || [17, 27, 21, 21, 17, 17, 17] });

  /* ---------- peças de hotel ----------
     emissivo: 0..1 normal (letreiros, lâmpadas); 2..3 = janela (de dia vidro, de noite luz quente com força e-2);
     3..4 = água de piscina (de noite acende azul com força e-3); < 0 = translúcido */
  const C = {
    branco: hex('#f2f0ea'), creme: hex('#ece3cf'), cinza: hex('#b9bcbc'), cinzaE: hex('#6f7477'), teto: hex('#c9cbc8'), tetoE: hex('#8d9295'),
    vidro: hex('#3f5868'), vidroA: hex('#5d8297'), vidroE: hex('#24323b'), telha: hex('#ad5a3a'), telhaE: hex('#7c3f2a'), marrom: hex('#6b4630'),
    rosa: hex('#efc3c5'), rosaE: hex('#d9a3a6'), agua: hex('#3fb4d8'), aguaE: hex('#2a8fc0'), borda: hex('#e3dccb'), deck: hex('#cdb594'),
    grama: hex('#6aa84f'), areia: hex('#ead7a6'), palha: hex('#b8935a'), madeira: hex('#7a5232'), verm: hex('#c62828'), azul: hex('#1f5fbf'),
    amarelo: hex('#f6c21c'), laranja: hex('#f08a24'), verde: hex('#2e9e4a'), tijolo: hex('#b4643b'), luz: hex('#ffe3a3'), prata: hex('#c9ced3')
  };
  const area2 = (P) => { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return a / 2; };
  const ccw = (P) => (area2(P) >= 0 ? P : P.slice().reverse());
  const centro = (P) => { let x = 0, y = 0; for (const p of P) { x += p[0]; y += p[1]; } return [x / P.length, y / P.length]; };
  // triangulação por orelhas (polígono simples, anti-horário)
  function orelhas(P) {
    const n = P.length, idx = []; for (let i = 0; i < n; i++) idx.push(i);
    const out = []; let guarda = 0;
    const cruz = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    while (idx.length > 3 && guarda++ < 5000) {
      let achou = false;
      for (let k = 0; k < idx.length; k++) {
        const ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length], a = P[ia], b = P[ib], c = P[ic];
        if (cruz(a, b, c) <= 1e-9) continue;
        let ok = true;
        for (const j of idx) { if (j === ia || j === ib || j === ic) continue; const p = P[j]; if (cruz(a, b, p) >= 0 && cruz(b, c, p) >= 0 && cruz(c, a, p) >= 0) { ok = false; break; } }
        if (!ok) continue;
        out.push([ia, ib, ic]); idx.splice(k, 1); achou = true; break;
      }
      if (!achou) { // polígono ruim: leque
        for (let k = 1; k + 1 < idx.length; k++) out.push([idx[0], idx[k], idx[k + 1]]);
        return out;
      }
    }
    if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
    return out;
  }
  M.chao = function (P, z, cor, em) { P = ccw(P); for (const [a, b, c] of orelhas(P)) this.tri([P[a][0], P[a][1], z], [P[b][0], P[b][1], z], [P[c][0], P[c][1], z], cor, em); };
  M.prisma = function (P, z0, z1, cor, corTopo, semTopo) {
    P = ccw(P);
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], cor); }
    if (!semTopo) this.chao(P, z1, corTopo || cor);
  };
  // polígono afastado para fora (d > 0) ou para dentro (d < 0) pela bissetriz de cada canto (bom para plantas ortogonais simples)
  function afasta(P, d) {
    P = ccw(P); const n = P.length, o = [];
    for (let i = 0; i < n; i++) {
      const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
      let u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; const lu = Math.hypot(u[0], u[1]) || 1, lv = Math.hypot(v[0], v[1]) || 1;
      u = [u[0] / lu, u[1] / lu]; v = [v[0] / lv, v[1] / lv];
      const n1 = [u[1], -u[0]], n2 = [v[1], -v[0]]; let m = [n1[0] + n2[0], n1[1] + n2[1]]; const lm = Math.hypot(m[0], m[1]) || 1; m = [m[0] / lm, m[1] / lm];
      const k = Math.min(3, 1 / Math.max(0.3, m[0] * n1[0] + m[1] * n1[1]));
      o.push([b[0] + m[0] * d * k, b[1] + m[1] * d * k]);
    }
    return o;
  }
  // retângulo mínimo (centro, largura >= profundidade, ângulo da largura)
  function retangulo(P) {
    let best = null;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], an = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(-an), s = Math.sin(-an);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of P) { const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const A = (x1 - x0) * (y1 - y0);
      if (!best || A < best.A) { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = rot(mx, my, an); best = { A, cx: r[0], cy: r[1], w: x1 - x0, d: y1 - y0, ang: an }; }
    }
    if (best.d > best.w) { const t = best.w; best.w = best.d; best.d = t; best.ang += Math.PI / 2; }
    return best;
  }
  const retPoli = (cx, cy, w, d, ang) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const r = rot(i * w / 2, j * d / 2, ang); return [cx + r[0], cy + r[1]]; });
  const elipsePoli = (cx, cy, rx, ry, ang, n, ond, seed) => { const r = rnd(seed || 7), o = []; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, k = 1 + (ond || 0) * (Math.sin(a * 3 + r() * 6) * 0.6 + (r() - 0.5) * 0.5), p = rot(Math.cos(a) * rx * k, Math.sin(a) * ry * k, ang || 0); o.push([cx + p[0], cy + p[1]]); } return o; };

  // janelas em todas as faces: por andar, janelas de larg x alt a cada passo; acesas ao acaso à noite
  function janelas(g, P, z0, andares, hA, o) {
    o = o || {}; P = ccw(P);
    const passo = o.passo || 3.6, larg = o.larg || 1.8, alt = o.alt || 1.5, cor = o.cor || C.vidro, peit = o.peit == null ? 0.9 : o.peit, r = rnd(o.seed || 99), acesas = o.acesas == null ? 0.62 : o.acesas;
    const faixa = o.faixa;   // janela em fita contínua (prédios de vidro)
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 2.5) continue;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = uy * 0.09, ny = -ux * 0.09;
      const n = faixa ? Math.max(1, Math.round(L / 6)) : Math.floor((L - 1) / passo);
      if (n < 1) continue;
      const seg = faixa ? L / n : passo, w = faixa ? seg - 0.25 : larg, ini = faixa ? 0 : (L - n * passo) / 2;
      for (let f = 0; f < andares; f++) {
        const za = z0 + f * hA + peit, zb = za + alt;
        for (let k = 0; k < n; k++) {
          const t = ini + (k + 0.5) * seg, x0 = a[0] + ux * (t - w / 2) + nx, y0 = a[1] + uy * (t - w / 2) + ny, x1 = a[0] + ux * (t + w / 2) + nx, y1 = a[1] + uy * (t + w / 2) + ny;
          const e = r() < acesas ? 2.55 + r() * 0.45 : 2.05;
          g.quad([x0, y0, za], [x1, y1, za], [x1, y1, zb], [x0, y0, zb], cor, e);
        }
      }
    }
  }
  // varandas: lajes finas para fora em cada face e andar (com guarda-corpo)
  function varandas(g, P, z0, andares, hA, cor, prof, corG) {
    P = ccw(P); prof = prof || 1.3;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 6) continue;
      const an = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = Math.sin(an), ny = -Math.cos(an), cx = (a[0] + b[0]) / 2 + nx * prof / 2, cy = (a[1] + b[1]) / 2 + ny * prof / 2;
      for (let f = 1; f < andares; f++) { const z = z0 + f * hA; g.caixa(cx, cy, z - 0.18, L - 1.2, prof, 0.18, cor, an); g.caixa(cx + nx * prof / 2, cy + ny * prof / 2, z, L - 1.2, 0.08, 1.0, corG || cor, an); }
    }
  }
  // telhado de quatro águas sobre retângulo (largura >= profundidade), com beiral
  function telhado4(g, cx, cy, w, d, z0, h, ang, cor, beiral) {
    if (d > w) { const t = w; w = d; d = t; ang += Math.PI / 2; }
    const b = beiral == null ? 0.8 : beiral, W = w / 2 + b, D = d / 2 + b, rr = Math.max(0, W - D);
    const P = (x, y, z) => { const r = rot(x, y, ang); return [cx + r[0], cy + r[1], z0 + z]; };
    const A = P(-W, -D, 0), B = P(W, -D, 0), Cc = P(W, D, 0), Dd = P(-W, D, 0), R1 = P(-rr, 0, h), R2 = P(rr, 0, h);
    g.quad(A, B, R2, R1, cor); g.quad(Cc, Dd, R1, R2, cor); g.tri(B, Cc, R2, cor); g.tri(Dd, A, R1, cor);
  }
  // ala com telhado: caixa (andares) + janelas + telhado de quatro águas
  function ala(g, cx, cy, w, d, ang, andares, o) {
    o = o || {}; const hA = o.hA || 3.2, z1 = andares * hA + (o.base || 0.4), P = retPoli(cx, cy, w, d, ang);
    g.prisma(P, 0, z1, o.parede || C.creme, o.parede || C.creme);
    if (o.faixa !== false) for (let f = 1; f < andares; f++) { const Q = afasta(P, 0.12); g.prisma(Q, f * hA + 0.2, f * hA + 0.45, o.friso || C.branco, null, true); }
    janelas(g, P, o.base || 0.4, andares, hA, o.jan || {});
    if (o.telhado !== false) telhado4(g, cx, cy, w, d, z1, o.hT || Math.min(w, d) * 0.32, ang, o.telha || C.telha, o.beiral);
    return z1;
  }
  function piscina(g, P, o) {
    o = o || {};
    const z = o.z || 0, borda = afasta(P, o.borda || 1.4);
    if (o.deck) g.chao(afasta(P, o.deck), z + 0.06, o.corDeck || C.deck);
    g.chao(borda, z + 0.1, o.corBorda || C.borda);
    if (z > 0.3) g.prisma(borda, 0, z + 0.1, o.corBorda || C.borda, null, true);
    g.chao(P, z + 0.16, o.cor || C.agua, o.em || 3.85);
  }
  function guardaSol(g, x, y, cor, r) { g.cilindro(x, y, 0, 0.05, 0.05, 2.3, 3, C.cinzaE); g.cilindro(x, y, 2.05, r || 1.4, 0, 0.6, 6, cor); }
  function espreguicadeira(g, x, y, a) { g.caixa(x, y, 0.15, 1.9, 0.65, 0.25, C.branco, a); }
  function quiosque(g, x, y, r, h) { for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.78; g.cilindro(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, 0, 0.12, 0.12, h, 4, C.madeira); } g.cilindro(x, y, h, r, 0, r * 0.9, 8, C.palha); }
  function poste(g, x, y, h) { g.cilindro(x, y, 0, 0.09, 0.07, h || 4, 4, C.cinzaE); g.e = 1.15; g.ovo(x, y, (h || 4) + 0.15, 0.3, 0.3, 0.3, 4, 2, C.luz); g.e = 0; }
  // letreiro virado para o ângulo 'ang' (normal da face), em placa opcional
  function placa(g, txt, cx, cy, z0, px, ang, cor, fundo, prof) {
    const nx = Math.cos(ang), ny = Math.sin(ang), ex = -ny, ey = nx, w = txt.length * 6 * px + px * 4, h = 9 * px;
    if (fundo) g.caixa(cx - nx * (prof || 0.3) / 2, cy - ny * (prof || 0.3) / 2, z0 - px * 1.2, w, prof || 0.3, h, fundo, Math.atan2(ey, ex));
    const e0 = g.e; g.e = 0.95; letreiro(g, txt, cx + nx * 0.02, cy + ny * 0.02, z0, px, ex, ey, nx, ny, cor); g.e = e0;
  }
  function placaVertical(g, txt, cx, cy, z1, px, ang, cor) {   // letras empilhadas de cima para baixo
    const nx = Math.cos(ang), ny = Math.sin(ang), e0 = g.e; g.e = 0.95;
    for (let k = 0; k < txt.length; k++) letreiro(g, txt[k], cx, cy, z1 - (k + 1) * 9 * px, px, -ny, nx, nx, ny, cor);
    g.e = e0;
  }
  function palmeiras(g, pts, r, hmin) { for (const p of pts) palmeira(g, p[0], p[1], (hmin || 7) + r() * 4, r); }
  // pontos ao longo de um polígono (borda), a cada passo
  function aoLongo(P, passo, fora) {
    P = ccw(P); const o = []; const Q = fora ? afasta(P, fora) : P;
    for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = passo / 2; t < L; t += passo) o.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]); }
    return o;
  }
  // toboágua: tubo em espiral descendo de uma torre (barras), de (x,y) para a direção 'a'
  function toboagua(g, x, y, z, a, cor, voltas, raio) {
    let p = [x, y, z]; const n = Math.round(14 * (voltas || 1.5)), R = raio || 4;
    for (let i = 1; i <= n; i++) {
      const t = i / n, an = a + t * (voltas || 1.5) * 6.283, cx = x + Math.cos(a) * (R + t * 14), cy = y + Math.sin(a) * (R + t * 14);
      const q = [cx + Math.cos(an) * R, cy + Math.sin(an) * R, z * (1 - t) + 0.6];
      g.barra(p, q, 0.9, cor); p = q;
    }
  }
  function torreTobo(g, x, y, h, cor) {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.cilindro(x + i * 1.6, y + j * 1.6, 0, 0.18, 0.18, h, 4, cor || C.cinzaE);
    g.caixa(x, y, h, 4.4, 4.4, 0.3, C.amarelo); g.piramide(x, y, h + 2.4, 5, 5, 1.6, cor || C.azul);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.cilindro(x + i * 2, y + j * 2, h, 0.08, 0.08, 2.4, 3, C.branco);
  }
  function gramado(g, P, cor) { g.chao(P, 0.04, cor || C.grama); }

  /* ================= hotéis ================= */
  const GEO = DADOS.geo || {};
  const um = (k, n) => ((GEO[k] || {})[n] || [])[0];
  const todos = (k, n) => (GEO[k] || {})[n] || [];

  function mabu() {
    const g = new Malha(), r = rnd(301);
    // gramados e caminhos
    gramado(g, [[-150, -100], [-40, -130], [10, -120], [40, -60], [10, 10], [-40, 20], [-60, -40], [-100, -80]], hex('#74ad57'));
    // prédio principal baixo (recepção, restaurantes, spa): dois andares, cobertura clara
    const P = um('mabu', 'principal');
    if (P) { g.prisma(P, 0, 9.2, C.creme, C.teto); g.prisma(afasta(P, 0.15), 9.2, 10.0, C.branco, C.teto, true); janelas(g, P, 0.6, 2, 4.2, { passo: 4.6, larg: 2.8, alt: 2.2, cor: C.vidroA, seed: 3 }); }
    // ponta redonda (salão) com cúpula de vidro
    g.cilindro(-52, -12, 0, 10, 10, 9.6, 14, C.branco, C.teto); g.cupula(-52, -12, 9.6, 8.5, 0.55, 14, 3, C.vidroA, -0.35);
    // torre de 13 andares (branca, janelas em fileira, caixa d'água e casa de máquinas no topo)
    const T = um('mabu', 'torre');
    if (T) {
      const hA = 3.1, n = 13, z1 = 1 + n * hA;
      g.prisma(T, 0, z1, C.branco, C.teto); janelas(g, T, 1, n, hA, { passo: 3.3, larg: 2.2, alt: 1.6, cor: C.vidro, seed: 5 });
      g.prisma(afasta(T, 0.2), z1, z1 + 1.1, C.branco, C.teto, true);
      const R = retangulo(T); g.caixa(R.cx, R.cy, z1, 14, 7, 4.2, C.cinza, R.ang); g.caixa(R.cx + Math.cos(R.ang) * 20, R.cy + Math.sin(R.ang) * 20, z1, 6, 6, 3, C.cinza, R.ang);
      placa(g, 'MABU', R.cx - Math.cos(R.ang) * (R.w / 2 + 0.05), R.cy - Math.sin(R.ang) * (R.w / 2 + 0.05), z1 - 7, 0.55, R.ang + Math.PI, C.branco, C.azul);
    }
    const A = um('mabu', 'ala');
    if (A) { const z1 = 1 + 4 * 3.2; g.prisma(A, 0, z1, C.branco, C.teto); janelas(g, A, 1, 4, 3.2, { passo: 3.4, cor: C.vidro, seed: 6 }); varandas(g, A, 1, 4, 3.2, C.branco, 1.1, C.vidroA); }
    const SU = um('mabu', 'sul');
    if (SU) { const z1 = 1 + 4 * 3.2; g.prisma(SU, 0, z1, C.creme, C.teto); janelas(g, SU, 1, 4, 3.2, { passo: 3.4, cor: C.vidro, seed: 7 }); }
    // entrada: pórtico com letreiro azul MABU THERMAS e chafariz na rotatória
    const ea = 205 * DEG, ex = Math.cos(ea), ey = Math.sin(ea);
    g.caixa(-158, -55, 4.2, 22, 10, 0.6, C.branco, ea + Math.PI / 2); for (const s of [-1, 1]) g.cilindro(-158 + ey * s * 9, -55 - ex * s * 9, 0, 0.35, 0.35, 4.2, 6, C.branco);
    g.caixa(-158 + ex * 5.2, -55 + ey * 5.2, 4.8, 20, 0.6, 2.6, C.azul, ea + Math.PI / 2);
    placa(g, 'MABU THERMAS', -158 + ex * 5.55, -55 + ey * 5.55, 5.55, 0.24, ea, C.branco);
    piscina(g, elipsePoli(-171, -62, 6.5, 6.5, 0, 14), { z: 0.5, cor: C.aguaE, em: 3.6 }); g.e = 0.6; for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; g.barra([-171 + Math.cos(a) * 1.2, -62 + Math.sin(a) * 1.2, 0.7], [-171 + Math.cos(a) * 0.3, -62 + Math.sin(a) * 0.3, 4.2], 0.18, hex('#cdefff')); } g.e = 0;
    // piscinas termais do OSM + cadeia de piscinas entre palmeiras, quiosques de palha, guarda-sóis azuis
    for (const Q of todos('mabu', 'piscinas')) piscina(g, Q, { deck: 3.2 });
    const cadeia = [[-30, -40, 9, 6, 0.4], [-18, -18, 8, 5, -0.6], [4, -10, 7, 5, 0.3], [-35, -95, 8, 5, 0.8]];
    cadeia.forEach(([x, y, a, b, an], i) => piscina(g, elipsePoli(x, y, a, b, an, 16, 0.25, i + 3), { deck: 3 }));
    for (const [x, y] of [[-28, -30], [-8, -25], [-40, -60], [12, -40], [22, -95], [-48, -82], [-22, -112], [25, -20]]) quiosque(g, x, y, 3.4, 2.6);
    // Blue Park: praia artificial com ondas, areia, guarda-sóis, toboáguas e quiosques
    const lagoa = [[14, 60], [25, 78], [55, 84], [85, 78], [98, 66], [92, 45], [75, 28], [52, 14], [30, 14], [16, 32]];
    g.chao([[85, 84], [104, 78], [116, 52], [112, 20], [96, 4], [60, -2], [40, 6], [52, 14], [75, 28], [92, 45], [98, 66]], 0.08, C.areia);
    piscina(g, lagoa, { borda: 2.2, corBorda: C.areia, cor: hex('#62d0d8'), em: 3.7 });
    for (let i = 0; i < 9; i++) { const t = i / 8; g.e = 0.2; g.caixa(30 + t * 50, 76 - t * 4, 0.2, 7, 0.6, 0.12, hex('#e8fbff'), -0.1); g.e = 0; }   // ondas
    const cores = [C.azul, hex('#2f7de1'), hex('#1b4f9c')];
    for (let i = 0; i < 60; i++) { const x = 62 + r() * 48, y = 4 + r() * 70; if (dentro(lagoa, x, y)) continue; guardaSol(g, x, y, cores[i % 3], 1.3); if (i % 2) espreguicadeira(g, x + 1.4, y - 0.8, 0.4); }
    torreTobo(g, 66, -4, 14, C.azul); toboagua(g, 66, -4, 14, 200 * DEG, hex('#f5a623'), 1.2, 3.5); toboagua(g, 66, -4, 12, 250 * DEG, C.azul, 1.6, 3); toboagua(g, 66, -4, 10, 300 * DEG, C.verm, 1.0, 3);
    for (const [x, y] of [[118, 92], [130, 80], [142, 70], [120, 66], [108, 100], [136, 96]]) quiosque(g, x, y, 4, 3);
    // palmeiras e postes
    palmeiras(g, [[-60, -30], [-62, -50], [-48, -70], [-30, -78], [-12, -60], [0, -35], [10, -55], [30, -70], [40, -90], [-10, -95], [-60, -100], [-130, -70], [-145, -85], [-150, -40], [-175, -45], [-180, -75], [20, 0], [35, 10], [10, 45], [5, 95], [100, 10], [105, 40], [110, 70], [-10, -130], [15, -120]], r, 8);
    for (let i = 0; i < 14; i++) poste(g, -140 + i * 12, -95 + i * 3, 4);
    return g;
  }

  function bourbon() {
    const g = new Malha(), r = rnd(302);
    const H = um('bourbon', 'hotel'), hA = 3.2, n = 4, z1 = 1 + n * hA;
    if (H) {
      g.prisma(H, 0, z1, C.branco, C.teto); janelas(g, H, 1, n, hA, { passo: 3.6, larg: 2.4, alt: 2.0, cor: C.vidro, seed: 11 });
      varandas(g, H, 1, n + 1, hA, C.branco, 1.4, hex('#dfe7ea'));
      g.prisma(afasta(H, 0.25), z1, z1 + 0.9, C.branco, C.teto, true);
      // casas de máquinas no telhado
      for (const p of H.filter((_, i) => i % 3 === 0)) g.caixa(p[0] * 0.85 + centro(H)[0] * 0.15, p[1] * 0.85 + centro(H)[1] * 0.15, z1, 5, 4, 2.2, C.cinza);
    }
    const CV = um('bourbon', 'conv');
    if (CV) { g.prisma(CV, 0, 9, hex('#e9e4da'), C.teto); g.prisma(afasta(CV, -6), 9, 11.5, C.vidroA, C.vidroA); janelas(g, CV, 0.5, 2, 4.2, { passo: 5, larg: 3.4, alt: 2.4, cor: C.vidroA, seed: 12, acesas: 0.4 }); }
    // entrada: duas torres de tijolo com o letreiro BOURBON e o vidro escuro entre elas
    const ang = -34 * DEG, nx = Math.cos(ang + Math.PI), ny = Math.sin(ang + Math.PI);   // frente para sudoeste (avenida)
    const T1 = [12, 72], T2 = [34, 58];
    for (const [x, y] of [T1, T2]) { g.caixa(x, y, 0, 7, 7, 24, C.tijolo, ang); g.caixa(x, y, 24, 7.6, 7.6, 0.6, hex('#8e4a2a'), ang); }
    g.caixa((T1[0] + T2[0]) / 2, (T1[1] + T2[1]) / 2, 0, 19, 6, 18, C.vidroE, ang);
    janelas(g, retPoli((T1[0] + T2[0]) / 2, (T1[1] + T2[1]) / 2, 19, 6, ang), 0.5, 5, 3.5, { faixa: true, alt: 3.0, peit: 0.2, cor: C.vidroE, seed: 13, acesas: 0.5 });
    placaVertical(g, 'BOURBON', T1[0] + nx * 3.6, T1[1] + ny * 3.6, 22.5, 0.36, ang + Math.PI, C.branco);
    // chafariz redondo no meio da rotatória da frente e piscina redonda dos fundos
    piscina(g, elipsePoli(19, -20, 9, 9, 0, 18), { z: 0.6, cor: C.aguaE, em: 3.6 });
    g.e = 0.5; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; g.barra([19 + Math.cos(a) * 3, -20 + Math.sin(a) * 3, 0.8], [19 + Math.cos(a) * 0.8, -20 + Math.sin(a) * 0.8, 5.5], 0.2, hex('#d8f3ff')); } g.e = 0;
    for (const Q of todos('bourbon', 'piscinas')) { piscina(g, Q, { deck: 7 }); const c = centro(Q); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; guardaSol(g, c[0] + Math.cos(a) * 17, c[1] + Math.sin(a) * 17, i % 2 ? C.branco : hex('#e9e2d0'), 1.3); espreguicadeira(g, c[0] + Math.cos(a) * 14.5, c[1] + Math.sin(a) * 14.5, a); } }
    palmeiras(g, [[0, 40], [-8, 50], [-15, 30], [55, 0], [70, -10], [95, 10], [120, 30], [135, 60], [110, 100], [90, 110], [60, 110], [40, 100], [5, -5], [30, -35], [8, -38], [45, -20], [-5, -25]], r, 9);
    for (let i = 0; i < 8; i++) poste(g, -10 + i * 7, -2 - i * 4.5, 4);
    return g;
  }

  function viale() {
    const g = new Malha(), r = rnd(303);
    const H = um('viale', 'hotel'), hA = 3.2, n = 4, z1 = 0.8 + n * hA;
    if (H) {
      g.prisma(H, 0, z1, hex('#eeeeea'), C.teto); janelas(g, H, 0.8, n, hA, { passo: 3.4, larg: 2.2, alt: 1.7, cor: C.vidro, seed: 21 });
      g.prisma(afasta(H, 0.2), z1, z1 + 1.0, hex('#8a6a4c'), C.teto, true);   // platibanda amadeirada
      for (let f = 1; f < n; f++) g.prisma(afasta(H, 0.1), 0.8 + f * hA + 0.1, 0.8 + f * hA + 0.4, hex('#8a6a4c'), null, true);
    }
    // piscinas: redonda elevada e a de baixo, com luz azul à noite
    piscina(g, elipsePoli(-94, -124, 15, 9, 20 * DEG, 18, 0.2, 4), { deck: 4 });
    piscina(g, elipsePoli(-88, -116, 6.5, 6.5, 0, 16), { z: 1.0, borda: 0.8, corBorda: hex('#d9d2c2') });
    for (let i = 0; i < 10; i++) espreguicadeira(g, -112 + i * 3, -136 + i * 0.6, 0.2);
    placa(g, 'VIALE', -60, -48, 1.2, 0.5, 0, C.branco, hex('#5b4632'));
    palmeiras(g, [[-110, -100], [-118, -112], [-75, -130], [-70, -110], [-105, -140], [-120, -128], [-66, -60], [-66, -80]], r, 8);
    return g;
  }

  function belmond() {
    const g = new Malha(), r = rnd(304);
    const alas = [[27, 80, 53, 41, 0], [9.5, 41, 13, 35, 0], [3, 16, 70, 16, 0], [-26.5, -19, 98, 23, 90 * DEG], [-8, -20, 14, 19, 0], [0, -62, 70, 16, 0], [-4, -95, 52, 54, 0]];
    const jan = { passo: 3.2, larg: 1.2, alt: 1.6, cor: hex('#3b4a52'), seed: 31 };
    for (const [x, y, w, d, a] of alas) {
      if (w > 40 && d > 40) {   // blocos com pátio: quatro alas em volta
        const t = 13;
        ala(g, x, y + d / 2 - t / 2, w, t, a, 3, { parede: C.rosa, friso: C.branco, telha: C.telha, jan, hT: 4 });
        ala(g, x, y - d / 2 + t / 2, w, t, a, 3, { parede: C.rosa, friso: C.branco, telha: C.telha, jan, hT: 4 });
        ala(g, x - w / 2 + t / 2, y, t, d - 2 * t + 2, a, 3, { parede: C.rosa, friso: C.branco, telha: C.telha, jan, hT: 4 });
        ala(g, x + w / 2 - t / 2, y, t, d - 2 * t + 2, a, 3, { parede: C.rosa, friso: C.branco, telha: C.telha, jan, hT: 4 });
        gramado(g, retPoli(x, y, w - 2 * t, d - 2 * t, a), hex('#5f9d48'));
      } else ala(g, x, y, w, d, a, 3, { parede: C.rosa, friso: C.branco, telha: C.telha, jan, hT: 4 });
    }
    const AX = um('belmond', 'anexo'); if (AX) { const R = retangulo(AX); ala(g, R.cx, R.cy, R.w, R.d, R.ang, 2, { parede: C.rosa, telha: C.telha, jan, hT: 3.5 }); }
    // torre branca do relógio na frente (oeste), com arcos e cúpula
    const tx = -42, ty = 4;
    g.caixa(tx, ty, 0, 7, 7, 22, C.branco); g.caixa(tx, ty, 22, 7.8, 7.8, 0.6, C.branco);
    g.caixa(tx, ty, 22.6, 5.6, 5.6, 4.2, C.branco); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.caixa(tx + i * 2.82, ty + j * 2.82, 23.2, i ? 0.1 : 2.6, j ? 0.1 : 2.6, 2.8, hex('#3a3a3a'));
    g.cilindro(tx, ty, 26.8, 2.6, 2.6, 1.2, 10, C.branco); g.cupula(tx, ty, 28, 2.6, 1.1, 10, 3, C.branco); g.cilindro(tx, ty, 30.8, 0.1, 0.05, 3, 4, C.cinzaE);
    for (const [i, j] of [[-1, 0], [0, 1], [0, -1]]) { g.e = 0.6; g.cilindro(tx + i * 3.56, ty + j * 3.56, 18.5, 1.3, 1.3, 0.1, 10, C.branco); g.e = 0; }
    g.e = 0.6; g.caixa(tx - 3.56, ty, 17.3, 0.12, 2.6, 2.6, hex('#fff6dc')); g.e = 0;
    // varanda de arcos na frente e o gramado com palmeiras-imperiais
    for (let k = 0; k < 14; k++) g.cilindro(-39.5, -60 + k * 6.6, 0, 0.35, 0.35, 3.4, 6, C.branco);
    g.caixa(-39.5, -17, 3.4, 1.6, 90, 0.4, C.branco);
    const PIS = todos('belmond', 'piscinas'); for (const Q of PIS) { piscina(g, Q, { deck: 5 }); const c = centro(Q); for (let i = 0; i < 10; i++) guardaSol(g, c[0] - 9 + i * 2.2, c[1] + 12, C.branco, 1.2); }
    g.chao(retPoli(46, -48, 18, 34, 0), 0.08, hex('#3f7f4f')); g.chao(retPoli(46, -48, 11, 24, 0), 0.1, hex('#5aa36a'));   // quadra de tênis
    for (let i = 0; i < 12; i++) palmeira(g, -55 - (i % 2) * 6, -80 + i * 14, 14 + r() * 3, r);
    for (let i = 0; i < 8; i++) poste(g, -48, -64 + i * 16, 3.6);
    return g;
  }

  function wish() {
    const g = new Malha(), r = rnd(305);
    const jan = { passo: 3.2, larg: 1.5, alt: 1.7, cor: hex('#45545c'), seed: 41 }, par = hex('#ecc9b2');
    const pred = todos('wish', 'predios'), andares = [3, 3, 3, 2, 3, 2, 2];
    pred.forEach((P, i) => {
      if (i === 3) { g.prisma(P, 0, 8.5, par, C.teto); g.prisma(afasta(P, 0.15), 8.5, 9.4, C.branco, C.teto, true); janelas(g, P, 0.6, 2, 3.9, Object.assign({}, jan, { larg: 2.4 })); return; }
      if (i === 6) return;   // base da torre (desenhada abaixo)
      const R = retangulo(P); ala(g, R.cx, R.cy, R.w, R.d, R.ang, andares[i] || 2, { parede: par, friso: C.branco, telha: hex('#c4572f'), jan, hT: Math.min(5, R.d * 0.35) });
    });
    // torre branca com cúpula de telha vermelha (marco do resort)
    const T = pred[6], c = T ? centro(T) : [2, 7];
    g.caixa(c[0], c[1], 0, 5, 5, 25, C.branco); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.caixa(c[0] + i * 2.55, c[1] + j * 2.55, 2, i ? 0.12 : 1.2, j ? 0.12 : 1.2, 21, hex('#dedad2'));
    g.caixa(c[0], c[1], 25, 5.8, 5.8, 0.5, C.branco); g.caixa(c[0], c[1], 25.5, 3.4, 3.4, 2.4, C.branco); g.e = 0.7; g.caixa(c[0], c[1], 26, 3.5, 3.5, 1.2, hex('#ffe8b0')); g.e = 0;
    g.piramide(c[0], c[1], 27.9, 4.6, 4.6, 2.4, hex('#c4572f')); g.cilindro(c[0], c[1], 30.2, 0.06, 0.04, 2.5, 3, C.cinzaE);
    // piscina com tendas brancas (cabanas)
    for (const Q of todos('wish', 'piscinas')) {
      piscina(g, Q, { deck: 6 }); const pc = centro(Q);
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.4, x = pc[0] + Math.cos(a) * 16, y = pc[1] + Math.sin(a) * 13; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.cilindro(x + p * 1.4, y + q * 1.4, 0, 0.08, 0.08, 2.6, 3, C.madeira); g.caixa(x, y, 2.6, 3.4, 3.4, 0.25, C.madeira); g.e = -0.25; g.caixa(x, y, 0.2, 3, 3, 2.3, C.branco); g.e = 0; }
    }
    for (const P of todos('wish', 'vilas')) { const R = retangulo(P); ala(g, R.cx, R.cy, R.w, R.d, R.ang, 2, { parede: par, friso: C.branco, telha: hex('#c4572f'), jan, hT: Math.min(4.5, R.d * 0.45) }); }
    placa(g, 'WISH', -35, 58, 0.6, 0.5, 120 * DEG, C.branco, hex('#3a3a3a'));
    palmeiras(g, [[-5, 20], [20, 15], [30, -5], [25, -25], [-10, -20], [-30, 10], [-40, 50], [-20, 60], [0, 60], [-55, -10], [-60, 20]], r, 8);
    return g;
  }

  function recanto() {
    const g = new Malha(), r = rnd(306);
    const parede = hex('#efe4d0'), marrom = hex('#6a4430'), jan = { passo: 3.3, larg: 1.6, alt: 1.6, cor: C.vidro, seed: 51 };
    const telhadinhos = (cx, cy, w, d, ang, z, k) => { const n = Math.max(3, Math.round(w / (k || 7))); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; for (const s of [-1, 1]) { const p = rot(t * w, s * (d / 2 - 2.2), ang); g.piramide(cx + p[0], cy + p[1], z, w / n * 0.98, 5.2, 4.2, marrom, ang); } } g.caixa(cx, cy, z, w - 2, d - 8, 2.2, marrom, ang); };
    // alas com telhados marrons
    const A = ala(g, -2.7, 48.6, 61, 19, 27.7 * DEG, 5, { parede, telhado: false, jan }); telhadinhos(-2.7, 48.6, 61, 19, 27.7 * DEG, A);
    ala(g, -37, 16, 43, 15, 90 * DEG, 3, { parede, telha: marrom, jan, hT: 5 });
    ala(g, -40, -12, 34, 30, 0, 3, { parede, telha: marrom, jan, hT: 7 }); ala(g, -12, -16, 26, 24, 0, 3, { parede, telha: marrom, jan, hT: 6 });
    ala(g, -30, -57, 47, 15, -57 * DEG, 3, { parede, telha: hex('#9c3b2a'), jan, hT: 5 });
    // salão de telhado piramidal (restaurante / lazer)
    ala(g, 76, -51, 50, 50, -30 * DEG, 2, { parede, telhado: false, jan: Object.assign({}, jan, { larg: 2.6 }) }); g.piramide(76, -51, 6.8, 54, 54, 11, marrom, -30 * DEG);
    // prédio principal de sete andares: alas creme com telhadinhos marrons e o átrio de vidro com moldura rosada no meio
    const PR = um('recanto', 'principal'), R = PR ? retangulo(PR) : { cx: 14, cy: -53, w: 55, d: 21, ang: -36 * DEG };
    const hz = ala(g, R.cx, R.cy, R.w, R.d, R.ang, 7, { parede, telhado: false, jan }); telhadinhos(R.cx, R.cy, R.w, R.d, R.ang, hz, 7.5);
    const fx = -Math.sin(R.ang), fy = Math.cos(R.ang);   // frente
    for (const s of [-1, 1]) { const f = R.d / 2 + 0.6; g.caixa(R.cx + fx * s * f, R.cy + fy * s * f, 0, 16, 1.4, hz + 3, hex('#e2b9a6'), R.ang); g.caixa(R.cx + fx * s * (f + 0.8), R.cy + fy * s * (f + 0.8), 1, 11, 0.4, hz, C.vidroE, R.ang); janelas(g, retPoli(R.cx + fx * s * (f + 0.8), R.cy + fy * s * (f + 0.8), 11, 0.4, R.ang), 1, 7, 3.2, { faixa: true, cor: C.vidroE, peit: 0.3, alt: 2.6, seed: 52 }); }
    g.caixa(R.cx - fx * (R.d / 2 + 5), R.cy - fy * (R.d / 2 + 5), 4.5, 18, 9, 0.4, C.vidroA, R.ang);
    placa(g, 'RECANTO', R.cx - fx * (R.d / 2 + 9.6), R.cy - fy * (R.d / 2 + 9.6), 5.2, 0.3, R.ang - Math.PI / 2, hex('#ffd87a'));
    // centro de convenções (cobertura branca)
    const CV = um('recanto', 'conv'); if (CV) { g.prisma(CV, 0, 11, hex('#e8e6e0'), C.branco); janelas(g, CV, 1, 2, 4.5, { passo: 6, larg: 3.5, alt: 2.4, cor: C.vidroA, seed: 53, acesas: 0.35 }); }
    // piscina com ilha e quiosque redondo de palha
    const PI = elipsePoli(35, 0, 27, 15, 10 * DEG, 22, 0.22, 9); piscina(g, PI, { deck: 5 });
    g.cilindro(45, -14, 0, 5, 5, 0.5, 12, C.areia); quiosque(g, 45, -14, 5.5, 3.2); g.cilindro(30, 6, 0, 2.6, 2.6, 0.5, 10, C.areia); palmeira(g, 30, 6, 8, r);
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; quiosque(g, 35 + Math.cos(a) * 34, 0 + Math.sin(a) * 21, 1.6, 2.3); }
    palmeiras(g, [[5, 20], [10, -10], [65, 20], [70, 0], [60, 30], [0, 0], [-60, 30], [-60, 0], [-10, 80], [30, 80]], r, 8);
    for (let i = 0; i < 6; i++) poste(g, -70 + i * 5, -30 - i * 7, 4);
    return g;
  }

  function vivaz() {
    const g = new Malha(), r = rnd(307);
    const H = um('vivaz', 'hotel');
    if (H) {
      const hA = 3.2;
      g.prisma(H, 0, 1 + 4 * hA, C.branco, C.teto); janelas(g, H, 1, 4, hA, { passo: 3.4, larg: 2.4, alt: 1.8, cor: C.vidroA, seed: 61 }); varandas(g, H, 1, 4, hA, C.branco, 1.2, C.vidroA);
      g.prisma(afasta(H, -5), 1 + 4 * hA, 1 + 5 * hA, C.branco, C.teto); janelas(g, afasta(H, -5), 1 + 4 * hA, 1, hA, { passo: 3.4, larg: 2.4, alt: 1.8, cor: C.vidroA, seed: 62 });
    }
    for (const Q of todos('vivaz', 'piscinas')) { piscina(g, Q, { deck: 5 }); const c = centro(Q); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; guardaSol(g, c[0] + Math.cos(a) * 15, c[1] + Math.sin(a) * 15, i % 2 ? C.branco : C.amarelo, 1.2); } }
    // Aquamania: piscina de ondas, rio lento, toboáguas coloridos e área infantil
    const PQ = um('vivaz', 'parque');
    if (PQ) { g.chao(PQ, 0.05, hex('#d8c9a5')); }
    piscina(g, elipsePoli(143, -5, 24, 15, -20 * DEG, 20, 0.25, 3), { deck: 2 });
    piscina(g, elipsePoli(104, -48, 16, 9, -30 * DEG, 16, 0.25, 4), { deck: 2 });
    piscina(g, elipsePoli(130, -72, 9, 6, 0, 14, 0.2, 5), { deck: 2, cor: hex('#56c7e8') });
    torreTobo(g, 118, -62, 15, C.amarelo); toboagua(g, 118, -62, 15, 160 * DEG, C.azul, 1.8, 3.5); toboagua(g, 118, -62, 13, 220 * DEG, C.amarelo, 1.2, 3); toboagua(g, 118, -62, 11, 280 * DEG, C.verm, 1.5, 2.5); toboagua(g, 118, -62, 15, 100 * DEG, hex('#1fa35b'), 0.8, 3);
    for (let i = 0; i < 5; i++) { const x = 128 + i * 3, y = -68; g.cilindro(x, y, 0, 0.3, 0.3, 3 + i % 3, 6, [C.amarelo, C.verm, C.azul][i % 3]); g.cupula(x, y, 3 + i % 3, 1.4, 0.6, 8, 2, [C.laranja, C.verde, C.amarelo][i % 3]); }
    for (let i = 0; i < 40; i++) { const x = 100 + r() * 70, y = -40 + r() * 70; if (PQ && !dentro(PQ, x, y)) continue; if (Math.hypot((x - 143) / 26, (y + 5) / 17) < 1) continue; guardaSol(g, x, y, [C.azul, C.amarelo, C.verm][i % 3], 1.2); }
    placa(g, 'VIVAZ', 10, 40, 0.8, 0.5, 90 * DEG, C.branco, hex('#2a6f4a'));
    placa(g, 'AQUAMANIA', 125, 32, 0.8, 0.35, 80 * DEG, C.amarelo, C.azul);
    palmeiras(g, [[-10, -30], [-25, -50], [5, -55], [20, -40], [-40, -20], [-55, 0], [60, 10], [70, -20], [90, 20], [160, 20], [170, -30]], r, 8);
    return g;
  }

  function rafain() {
    const g = new Malha(), r = rnd(308);
    const H = um('rafain', 'hotel'), hA = 3.3, n = 4, z1 = 0.6 + n * hA;
    if (H) {
      g.prisma(H, 0, z1, C.branco, C.teto); janelas(g, H, 0.6, n, hA, { faixa: true, alt: 1.5, cor: C.vidro, seed: 71 });
      for (let f = 0; f <= n; f++) g.prisma(afasta(H, 0.35), 0.6 + f * hA - 0.2, 0.6 + f * hA + 0.25, hex('#dfe3e5'), null, true);   // faixas
      g.prisma(afasta(H, 0.3), z1, z1 + 1.2, C.branco, C.teto, true);
    }
    for (const P of todos('rafain', 'conv')) { g.prisma(P, 0, 10, hex('#e6e3dc'), hex('#a9adb0')); janelas(g, P, 1, 1, 5, { passo: 7, larg: 4.5, alt: 3, cor: C.vidroA, seed: 72, acesas: 0.3 }); }
    for (const k of ['passarela', 'apoio']) { const P = um('rafain', k); if (P) g.prisma(P, 0, k === 'apoio' ? 6 : 4, C.branco, C.teto); }
    // piscina redonda e brinquedo aquático infantil colorido
    piscina(g, elipsePoli(11, -12, 8.5, 8.5, 0, 18), { deck: 5 });
    piscina(g, elipsePoli(27, -22, 7, 4.5, 30 * DEG, 14, 0.2, 2), { deck: 2, cor: hex('#5ccbe6') });
    torreTobo(g, 28, -22, 5, C.verm); toboagua(g, 28, -22, 5, 120 * DEG, C.amarelo, 0.6, 2); g.cupula(24, -24, 0.2, 1.8, 1.2, 8, 2, C.laranja);
    // arco da entrada: faixa prateada curva com a coluna vermelha, e o letreiro RAFAIN
    const a = 25 * DEG, ex = Math.cos(a), ey = Math.sin(a), ox = 88, oy = -50;
    let p0 = null; for (let i = 0; i <= 12; i++) { const t = i / 12, u = -16 + t * 32, z = 1 + 10 * Math.sin(t * Math.PI * 0.85); const p = [ox + ex * u, oy + ey * u, z]; if (p0) g.barra(p0, p, 1.4, C.prata); p0 = p; }
    g.cilindro(ox + ex * 6, oy + ey * 6, 0, 0.8, 0.8, 10.5, 10, C.verm);
    placa(g, 'RAFAIN', ox - ex * 10 - ey * 4, oy - ey * 10 + ex * 4, 0.9, 0.45, a - Math.PI / 2, C.verm, C.branco);
    palmeiras(g, [[0, -30], [-5, 0], [40, -35], [55, -10], [60, 20], [25, 40], [-10, 30]], r, 8);
    for (let i = 0; i < 8; i++) poste(g, 60 + i * 5, -60 + i * 2.3, 5);
    return g;
  }

  function nadai() {
    const g = new Malha(), r = rnd(309);
    const H = um('nadai', 'hotel'), hA = 3.1, n = 6, z1 = 1.2 + n * hA;
    if (H) {
      g.prisma(H, 0, z1, hex('#dcdcd8'), C.teto); janelas(g, H, 1.2, n, hA, { passo: 3.2, larg: 2.0, alt: 1.7, cor: C.vidroE, seed: 81 });
      for (const p of H) g.caixa(p[0], p[1], 0, 0.9, 0.9, z1 + 0.6, hex('#7d8285'));   // pilares de canto
      g.prisma(afasta(H, 0.2), z1, z1 + 0.8, hex('#7d8285'), C.teto, true);
      for (let i = 0; i < 6; i++) g.caixa(6 + i * 7.5, 22, z1 + 0.3, 6, 3.4, 0.25, hex('#1f3a5f'), 0);   // placas solares
    }
    piscina(g, elipsePoli(35, -8, 8, 4.5, 0, 14, 0.1, 3), { deck: 2.5 }); palmeira(g, 26, -6, 7, r); palmeira(g, 44, -10, 7, r);
    // totem verde NADAI CONFORT na calçada
    g.caixa(8, 31, 0, 2.2, 0.8, 6.5, hex('#20352c')); g.e = 0.9; g.caixa(8, 31.42, 0.5, 1.9, 0.05, 5.8, hex('#47c46f')); g.e = 0;
    placaVertical(g, 'NADAI', 8, 31.5, 6.0, 0.17, 90 * DEG, C.branco);
    return g;
  }

  function wyndham() {
    const g = new Malha();
    const P = um('wyndham', 'hotel'); if (P) { g.prisma(P, 0, 8, hex('#d7d8d4'), C.teto); janelas(g, P, 0.5, 2, 3.8, { passo: 4, larg: 3, alt: 2.4, cor: C.vidroA, seed: 91 }); }
    piscina(g, retPoli(22, 12, 10, 5.5, 0), { z: 8, borda: 0.8 });
    const cx = -3, cy = -2, w = 34, d = 17, n = 22, hA = 3.05, z0 = 8, z1 = z0 + n * hA, T = retPoli(cx, cy, w, d, 0);
    g.prisma(T, z0, z1, C.branco, C.teto); janelas(g, T, z0, n, hA, { passo: 3.1, larg: 2.0, alt: 1.6, cor: C.vidro, seed: 92 });
    for (const s of [-1, 1]) {   // faixa vermelha vertical no meio das faces largas, com o letreiro verde
      g.caixa(cx, cy + s * (d / 2 + 0.25), z0, 4.2, 0.5, n * hA + 3, hex('#b3262c'));
      placaVertical(g, 'WYNDHAM', cx, cy + s * (d / 2 + 0.55), z1 - 1, 0.42, s > 0 ? 90 * DEG : -90 * DEG, hex('#5fd37f'));
    }
    g.caixa(cx, cy, z1, w + 0.6, d + 0.6, 1.2, C.branco); g.caixa(cx + 6, cy, z1 + 1.2, 10, 8, 3.5, C.cinza); g.cilindro(cx + 6, cy, z1 + 4.7, 0.25, 0.08, 9, 4, C.cinzaE);
    g.e = 1; g.ovo(cx + 6, cy, z1 + 13.8, 0.35, 0.35, 0.35, 4, 2, hex('#ff3b30')); g.e = 0;
    return g;
  }

  function vialeTower() {
    const g = new Malha();
    const P = um('vialetower', 'hotel'); if (!P) return g;
    const n = 20, hA = 3.2, z0 = 0, z1 = 4 + n * hA;
    g.prisma(P, 0, 4, hex('#e4e2dc'), C.teto); g.prisma(afasta(P, -0.4), 4, z1, hex('#516f80'), C.teto);
    janelas(g, afasta(P, -0.4), 4, n, hA, { faixa: true, alt: 2.6, peit: 0.3, cor: hex('#5e8499'), seed: 101, acesas: 0.7 });
    const Q = ccw(afasta(P, -0.3));
    for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 4) continue; const k = Math.max(2, Math.round(L / 4)); for (let j = 0; j <= k; j++) { const t = j / k; g.caixa(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 4, 0.5, 0.5, n * hA, C.branco); } }
    // coroa: skybar de vidro iluminado com piscina
    g.prisma(afasta(P, 0.3), z1, z1 + 0.6, C.branco, C.teto);
    g.e = 0.75; g.prisma(afasta(P, -0.6), z1 + 0.6, z1 + 4.2, hex('#ffd98a'), C.teto, true); g.e = 0;
    const R = retangulo(P); piscina(g, retPoli(R.cx + 3, R.cy, 7, 4, R.ang), { z: z1 + 0.6, borda: 0.6 });
    g.prisma(afasta(P, -0.2), z1 + 4.2, z1 + 4.8, C.branco, C.teto);
    placa(g, 'VIALE', R.cx, R.cy + R.d / 2 + 0.4, z1 - 3, 0.5, 90 * DEG, C.branco);
    return g;
  }

  const SITIOS = [
    { nome: 'Mabu Thermas Grand Resort', id: 'mabu', ll: [-54.5545, -25.5672], fn: mabu },
    { nome: 'Bourbon Cataratas', id: 'bourbon', ll: [-54.5612, -25.5605], fn: bourbon },
    { nome: 'Viale Cataratas', id: 'viale', ll: [-54.5612, -25.5605], fn: viale },
    { nome: 'Belmond Hotel das Cataratas', id: 'belmond', ll: [-54.4385, -25.6840], fn: belmond },
    { nome: 'Wish Foz do Iguaçu', id: 'wish', ll: [-54.5197, -25.5805], fn: wish },
    { nome: 'Recanto Cataratas', id: 'recanto', ll: [-54.5484, -25.5118], fn: recanto },
    { nome: 'Vivaz Cataratas', id: 'vivaz', ll: [-54.52903, -25.58238], fn: vivaz },
    { nome: 'Rafain Palace', id: 'rafain', ll: [-54.5390, -25.5015], fn: rafain },
    { nome: 'Nadai Confort', id: 'nadai', ll: [-54.58133, -25.53464], fn: nadai },
    { nome: 'Wyndham Golden Foz', id: 'wyndham', ll: [-54.58916, -25.53855], fn: wyndham },
    { nome: 'Viale Tower', id: 'vialetower', ll: [-54.58596, -25.54729], fn: vialeTower }
  ];

  /* ---------- shader: a_e 0..1 brilho; 2..3 janela (acende à noite); 3..4 água de piscina (luz azul à noite); <0 translúcido ---------- */
  const VS = '#version 300 es\nin vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_e;uniform mat4 u_m;uniform float u_noite;out vec3 v_c;out float v_a;' +
    'void main(){vec3 p=a_p;vec3 n=a_n;float e=a_e;' +
    'vec3 L=normalize(vec3(-0.45,0.35,0.82));vec3 N=n.z<-0.05?-n:n;float d=max(dot(N,L),0.0);float amb=0.52+0.18*N.z;' +
    'float jan=step(1.5,e)*step(e,2.999);float pis=step(2.999,e);float em=(jan+pis)>0.5?0.0:max(e,0.0);' +
    'vec3 dia=a_c*(amb+0.55*d)+a_c*em*0.3+jan*vec3(0.06,0.08,0.1)*d+pis*vec3(0.08,0.12,0.14);' +
    'float hol=clamp(1.0-p.z/30.0,0.0,1.0)*(1.0-jan)*(1.0-pis);' +
    'float ac=clamp((e-2.4)*1.7,0.0,1.0)*jan;float az=clamp(e-3.0,0.0,1.0)*pis;' +
    'vec3 noi=a_c*(0.2+0.12*d)*(1.0-0.6*jan)+a_c*vec3(1.0,0.8,0.55)*0.4*hol+a_c*em*1.8+vec3(1.0,0.78,0.45)*ac*1.05+vec3(0.15,0.55,1.0)*az*0.95;' +
    'v_c=mix(dia,noi,u_noite);v_a=e<0.0?(1.0+e):1.0;gl_Position=u_m*vec4(p,1.0);}';
  const FS = '#version 300 es\nprecision mediump float;in vec3 v_c;in float v_a;out vec4 o;void main(){o=vec4(v_c*v_a,v_a);}';

  function camada() {
    let gl, prog, loc = {};
    const MM = new Float32Array(16);
    const partes = SITIOS.map((s) => ({ s, mc: null, u: 0, buf: null, nOp: 0, nTr: 0 }));
    function monta(p) {
      const t = performance.now(), malha = p.s.fn(), vv = malha.v, n = vv.length / 10;
      const op = [], tr = [];
      for (let i = 0; i < n; i += 3) (vv[i * 10 + 9] < 0 ? tr : op).push(i);
      const out = new Float32Array(n * 10); let o = 0;
      for (const lista of [op, tr]) for (const i of lista) { for (let k = 0; k < 30; k++) out[o + k] = vv[i * 10 + k]; o += 30; }
      p.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, p.buf); gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
      p.nOp = op.length * 3; p.nTr = tr.length * 3;
      S.montados++; S.tris += n / 3; S.ms = Math.round(performance.now() - t); S.porHotel[p.s.id] = Math.round(n / 3);
    }
    function liga(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const at = (nm, k, off) => { const l = loc[nm]; if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 40, off); if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(l, 0); };
      at('a_p', 3, 0); at('a_n', 3, 12); at('a_c', 3, 24); at('a_e', 1, 36);
    }
    return {
      id: 'hoteis-3d', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        for (const k of ['a_p', 'a_n', 'a_c', 'a_e']) loc[k] = gl.getAttribLocation(prog, k);
        loc.m = gl.getUniformLocation(prog, 'u_m'); loc.n = gl.getUniformLocation(prog, 'u_noite');
        for (const p of partes) { p.mc = window.maplibregl.MercatorCoordinate.fromLngLat(p.s.ll, 0); p.u = p.mc.meterInMercatorCoordinateUnits(); }
      },
      render(g, mat) {
        const voo = !!(window.__VOO__ && window.__VOO__.ativo), z = map.getZoom();
        if (!voo && z < MIN_Z) return;
        const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
        const nf = window.__FOZ_NIGHT__, noite = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (gl.bindVertexArray) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniform1f(loc.n, noite);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        let n = 0;
        for (const p of partes) {
          const dist = Math.hypot((p.s.ll[0] - c.lng) * mx, (p.s.ll[1] - c.lat) * 110574);
          if (dist > LONGE_M) continue;
          if (!p.buf) { try { monta(p); } catch (e) { S.erro = p.s.id + ': ' + String(e); console.warn('hoteis-3d', p.s.id, e); p.buf = -1; } }
          if (p.buf === -1) continue;
          for (let r = 0; r < 4; r++) { MM[r] = mat[r] * p.u; MM[4 + r] = -mat[4 + r] * p.u; MM[8 + r] = mat[8 + r] * p.u; MM[12 + r] = mat[r] * p.mc.x + mat[4 + r] * p.mc.y + mat[12 + r]; }
          gl.uniformMatrix4fv(loc.m, false, MM);
          gl.disable(gl.BLEND); gl.depthMask(true);
          liga(p.buf); gl.drawArrays(gl.TRIANGLES, 0, p.nOp);
          if (p.nTr) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, p.nOp, p.nTr); gl.depthMask(true); gl.disable(gl.BLEND); }
          n++;
        }
        for (const k of ['a_p', 'a_n', 'a_c', 'a_e']) if (loc[k] >= 0) gl.disableVertexAttribArray(loc[k]);
        S.desenhados = n;
      }
    };
  }

  /* ---------- tira os prédios genéricos e as árvores ilustrativas de dentro dos lotes; convive com os outros filtros ---------- */
  function instalaFiltro(ids, polys) {
    const CAMADAS_PREDIO = ['footprints-walls', 'footprints-roofs'];
    const EXCL = ids.length ? ['!', ['in', ['id'], ['literal', ids]]] : null, MARCA = EXCL && JSON.stringify(EXCL);
    const ARV = polys.length ? ['!', ['within', { type: 'MultiPolygon', coordinates: polys }]] : null, MARCA2 = ARV && JSON.stringify(ARV);
    const junta = (f, E, Mk) => (!E ? f : !f ? E : JSON.stringify(f).indexOf(Mk) >= 0 ? f : ['all', f, E]);
    const orig = map.setFilter.bind(map);
    map.setFilter = function (id, f, o) {
      if (CAMADAS_PREDIO.indexOf(id) >= 0) f = junta(f, EXCL, MARCA); else if (id === 'veg-trees') f = junta(f, ARV, MARCA2);
      return orig(id, f, o);
    };
    for (const id of CAMADAS_PREDIO) if (map.getLayer(id) && EXCL) orig(id, junta(map.getFilter(id), EXCL, MARCA));
    if (ARV && map.getLayer('veg-trees')) orig('veg-trees', junta(map.getFilter('veg-trees'), ARV, MARCA2));
    S.escondidos = ids.length;
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 300); return; }
    map = s.map;
    try {
      instalaFiltro(DADOS.esconder || [], DADOS.lotes || []);
      const L = map.getStyle().layers, sym = L.find((l) => l.type === 'symbol');
      map.addLayer(camada(), map.getLayer('arvores-3d') ? 'arvores-3d' : (sym ? sym.id : undefined));
      map.triggerRepaint();
    } catch (e) { S.erro = String(e); console.warn('hoteis-3d', e); }
  }
  // para testes fora do navegador
  window.__HOTEIS_SITIOS__ = SITIOS;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
