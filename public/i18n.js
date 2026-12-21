// Interface language: Русский (as written), English, Українська.
// Works on the text the game shows: exact phrases from the table, plus patterns for texts with numbers.
(function(){
  const KEY="last-one-lang";
  let lang="ru";
  try{ lang=localStorage.getItem(KEY)||"ru"; }catch{}
  window.lastOneLang=lang;
  window.lastOneSetLang=(l)=>{ try{localStorage.setItem(KEY,l);}catch{} location.reload(); };
  if(lang==="ru") return;

  // [Russian, English, Ukrainian]
  const T=[
    ["Играть","Play","Грати"],["ИГРАТЬ","PLAY","ГРАТИ"],["Играть »","Play »","Грати »"],["Бойцы","Fighters","Бійці"],["Друзья","Friends","Друзі"],
    ["Задания","Quests","Завдання"],["Пасс","Pass","Пас"],["Рейтинг","Ranking","Рейтинг"],["Магазин","Shop","Магазин"],["🛍 Магазин","🛍 Shop","🛍 Магазин"],
    ["Настройки","Settings","Налаштування"],["Закрыть","Close","Закрити"],["Выйти","Leave","Вийти"],["Выйти в меню","Back to menu","Вийти в меню"],
    ["Выйти из матча","Leave the match","Вийти з матчу"],["Выйти из матча?","Leave the match?","Вийти з матчу?"],["Продолжить","Continue","Продовжити"],["Старт","Start","Старт"],["Пригласить","Invite","Запросити"],
    ["Позвать друзей","Invite friends","Покликати друзів"],["Пригласить друга","Invite a friend","Запросити друга"],["Комната ожидания","Waiting room","Кімната очікування"],
    ["Ждём, когда хост нажмёт «Старт»…","Waiting for the host to press «Start»…","Чекаємо, поки хост натисне «Старт»…"],
    ["Отправь ссылку друзьям. Ботов нет, играете только вы.","Send the link to your friends. No bots — only you play.","Надішли посилання друзям. Ботів немає, граєте тільки ви."],
    ["Выживание","Survival","Виживання"],["🌋 Выживание","🌋 Survival","🌋 Виживання"],["Забег","Race","Забіг"],["🏁 Забег","🏁 Race","🏁 Забіг"],["Турнир","Tournament","Турнір"],["🏆 Турнир","🏆 Tournament","🏆 Турнір"],
    ["Режим и карта","Mode and map","Режим і карта"],["Трасса","Track","Траса"],["Игроков","Players","Гравців"],["Режим игры","Game mode","Режим гри"],["Карта","Map","Карта"],
    ["Три этажа","Three floors","Три поверхи"],["Три этажа рушащихся плит. Последний на ногах побеждает","Three floors of falling tiles. Last one standing wins","Три поверхи плит, що руйнуються. Перемагає останній на ногах"],
    ["Полоса препятствий. Добеги первым","Obstacle course. Be the first to finish","Смуга перешкод. Добіжи першим"],["Забег, полуфинал и финал — до чемпиона","Race, semi-final and final — to the champion","Забіг, півфінал і фінал — до чемпіона"],
    ["🏁 Классика","🏁 Classic","🏁 Класика"],["⏩ Конвейеры","⏩ Conveyors","⏩ Конвеєри"],["✨ Мигающие","✨ Blinking","✨ Миготливі"],["🧱 Толкачи","🧱 Pushers","🧱 Штовхачі"],["🌪️ Хаос","🌪️ Chaos","🌪️ Хаос"],["🎲 Случайная","🎲 Random","🎲 Випадкова"],
    ["Классика","Classic","Класика"],["Конвейеры","Conveyors","Конвеєри"],["Мигающие плиты","Blinking tiles","Миготливі плити"],["Стены-толкачи","Pusher walls","Стіни-штовхачі"],["Хаос","Chaos","Хаос"],
    ["🎲 Случайная трасса","🎲 Random track","🎲 Випадкова траса"],
    ["Прыжок","Jump","Стрибок"],["Нырок","Dive","Пірнання"],["Толчок","Push","Поштовх"],["Щит","Shield","Щит"],
    ["Управление","Controls","Керування"],["Управление на телефоне","Phone controls","Керування на телефоні"],["Вариант управления","Control layout","Варіант керування"],
    ["Стандарт","Standard","Стандарт"],["Лёгкое","Easy","Легке"],["Джойстик","Joystick","Джойстик"],["Стрелки","Arrows","Стрілки"],["Плавающий","Floating","Плаваючий"],
    ["Авто-поворот камеры","Auto camera turn","Автоповорот камери"],["Выкл.","Off","Вимк."],["Слабый","Weak","Слабкий"],["Сильный","Strong","Сильний"],
    ["Чувствительность камеры","Camera sensitivity","Чутливість камери"],["Размер кнопок","Button size","Розмір кнопок"],["Прозрачность","Opacity","Прозорість"],
    ["Тонкая настройка","Fine tuning","Тонке налаштування"],["Сбросить управление","Reset controls","Скинути керування"],["Полный экран","Full screen","Повний екран"],
    ["Музыка","Music","Музика"],["Звуки","Sounds","Звуки"],["Звук","Sound","Звук"],["Графика","Graphics","Графіка"],["Низкая","Low","Низька"],["Средняя","Medium","Середня"],["Высокая","High","Висока"],
    ["Язык","Language","Мова"],["Поверни телефон горизонтально","Turn your phone sideways","Поверни телефон горизонтально"],["Поверни телефон","Turn your phone","Поверни телефон"],
    ["Никнейм","Nickname","Нікнейм"],["Флаг","Flag","Прапор"],["ВЫБОР БОЙЦА","CHOOSE A FIGHTER","ВИБІР БІЙЦЯ"],["У каждого свой приём","Each has their own move","У кожного свій прийом"],
    ["ВЫБРАТЬ","SELECT","ОБРАТИ"],["✓ ВЫБРАН","✓ SELECTED","✓ ОБРАНО"],["КУПИТЬ","BUY","КУПИТИ"],["ОТКРЫТ","OPEN","ВІДКРИТО"],["✓ ЕСТЬ","✓ OWNED","✓ Є"],["В ПАССЕ","IN PASS","У ПАСІ"],["🎟 В ПАССЕ","🎟 IN PASS","🎟 У ПАСІ"],
    ["БОЕВОЙ ПАСС","BATTLE PASS","БОЙОВИЙ ПАС"],["ЭПИЧЕСКИЕ НАГРАДЫ","EPIC REWARDS","ЕПІЧНІ НАГОРОДИ"],["КУПИТЬ ПАСС","BUY PASS","КУПИТИ ПАС"],["✓ Пасс куплен","✓ Pass bought","✓ Пас куплено"],
    ["📋 Задания пасса","📋 Pass quests","📋 Завдання паса"],["История наград","Reward history","Історія нагород"],["Ваш прогресс: ","Your progress: ","Твій прогрес: "],
    ["Закрыто","Locked","Закрито"],["Забрать","Claim","Забрати"],["✓ Есть","✓ Got","✓ Є"],["ГЛАВНЫЙ ПРИЗ","GRAND PRIZE","ГОЛОВНИЙ ПРИЗ"],["БОЕЦ:","FIGHTER:","БОЄЦЬ:"],["В пассе:","In the pass:","У пасі:"],
    ["МАГАЗИН БОЙЦОВ","FIGHTER SHOP","МАГАЗИН БІЙЦІВ"],["Новые скины и персонажи","New skins and characters","Нові скіни та персонажі"],["Способности","Abilities","Здібності"],
    ["🧪 Бета-тест: все бойцы пока открыты бесплатно. Цены — как будет после беты.","🧪 Beta test: all fighters are free for now. Prices are what they will be after the beta.","🧪 Бета-тест: усі бійці поки відкриті безкоштовно. Ціни — як буде після бети."],
    ["Победа!","Victory!","Перемога!"],["🏆 Победа!","🏆 Victory!","🏆 Перемога!"],["Не финишировал","Did not finish","Не фінішував"],["Новый рекорд!","New record!","Новий рекорд!"],
    ["Ты упал в лаву","You fell into the lava","Ти впав у лаву"],["🔥 Осталось трое!","🔥 Three left!","🔥 Залишилось троє!"],["Связь пропала — переподключаемся…","Connection lost — reconnecting…","Зв'язок зник — перепідключаємось…"],
    ["Загружаем арену…","Loading the arena…","Завантажуємо арену…"],["Будим бойцов…","Waking up the fighters…","Будимо бійців…"],["Разогреваем лаву…","Heating up the lava…","Розігріваємо лаву…"],["Почти готово…","Almost ready…","Майже готово…"],
    ["Дальше","Next","Далі"],["Понятно!","Got it!","Зрозуміло!"],["Камера","Camera","Камера"],
    ["Джойстик там, где ставишь левый палец. Камера крутится только свайпом правого пальца. Большой «Прыжок», рядом «Нырок».","The joystick appears where you put your left thumb. Swipe with the right thumb to turn the camera. Big «Jump», «Dive» next to it.","Джойстик там, де ставиш лівий палець. Камера крутиться лише свайпом правого пальця. Великий «Стрибок», поруч «Пірнання»."],
    ["Камера за спиной и сама разворачивается за тобой. Левый палец бежит, правый жмёт кнопки.","The camera stays behind you and turns by itself. Left thumb runs, right thumb presses buttons.","Камера за спиною і сама розвертається за тобою. Лівий палець біжить, правий тисне кнопки."],
    ["Камера за спиной, кнопки поменьше. Левый палец бежит, правый крутит камеру.","Camera behind you, smaller buttons. Left thumb runs, right thumb turns the camera.","Камера за спиною, кнопки менші. Лівий палець біжить, правий крутить камеру."],
    ["Кнопки-стрелки, камера за спиной.","Arrow buttons, camera behind you.","Кнопки-стрілки, камера за спиною."],
    ["Неподвижный джойстик в углу, камера за спиной.","Fixed joystick in the corner, camera behind you.","Нерухомий джойстик у куті, камера за спиною."],
    ["Левый палец — бег, правый — камера и кнопки.","Left thumb — run, right — camera and buttons.","Лівий палець — біг, правий — камера і кнопки."],
    ["🌐 Язык","🌐 Language","🌐 Мова"],["Сенсорное управление","Touch controls","Сенсорне керування"],["Движение справа","Movement on the right","Рух праворуч"],["Движение","Movement","Рух"],
    // Fighters
    ["Худи","Hoodie","Худі"],["Панда","Panda","Панда"],["Астронавт","Astronaut","Астронавт"],["Ниндзя","Ninja","Ніндзя"],["Динозавр","Dino","Динозавр"],["Пират","Pirate","Пірат"],
    ["Рыцарь","Knight","Лицар"],["Котик","Kitty","Котик"],["Банан","Banana","Банан"],["Заяц","Bunny","Заєць"],["Тарантул","Tarantula","Тарантул"],["Дракон Кун","Dragon Kun","Дракон Кун"],
    ["Кибер-кид","Cyber Kid","Кібер-кід"],["Утёнок","Duckling","Каченя"],["Волк","Wolf","Вовк"],["Змей","Snake","Змій"],["Мишка","Bear","Ведмедик"],["Красная панда","Red Panda","Червона панда"],
    ["Косатка","Orca","Косатка"],["Барсук","Badger","Борсук"],["Пантера","Panther","Пантера"],["Бычок","Bull","Бичок"],["Крокодил","Croc","Крокодил"],
    // Moves
    ["Хлопок","Clap","Плеск"],["Невесомость","Zero-G","Невагомість"],["Тень","Shadow","Тінь"],["Рёв","Roar","Рик"],["Ядро","Cannonball","Ядро"],["Щит-таран","Shield ram","Щит-таран"],
    ["Царапка","Scratch","Дряпка"],["Кожура","Banana peel","Шкірка"],["Прыть","Dash","Спритність"],["Паутина","Web","Павутина"],["Огонь","Fire","Вогонь"],["Разряд","Shock","Розряд"],
    ["Кря!","Quack!","Кря!"],["Вой","Howl","Виття"],["Укус","Bite","Укус"],["Объятия","Hug","Обійми"],["Вихрь","Whirl","Вихор"],["Цунами","Tsunami","Цунамі"],["Подкоп","Burrow","Підкоп"],
    ["Бросок","Pounce","Кидок"],["Таран","Ram","Таран"],["Хватка","Grab","Хватка"],
    ["Толкает всех рядом","Pushes everyone nearby","Штовхає всіх поруч"],["Мощный удар перед собой","A strong hit in front","Потужний удар перед собою"],
    ["Отталкивает и замедляет всех вокруг","Pushes away and slows everyone around","Відштовхує і сповільнює всіх навколо"],["Телепорт вперёд и удар","Teleport forward and hit","Телепорт уперед і удар"],
    ["Широкий рёв, сдувает тех, кто впереди","A wide roar blows away those in front","Широкий рик здуває тих, хто попереду"],["Самый дальний выстрел","The longest shot","Найдальший постріл"],
    ["Рывок под щитом — тебя не столкнуть","Dash behind a shield — nobody can push you","Ривок під щитом — тебе не зіштовхнути"],["Очень сильно, но в упор","Very strong, but point-blank","Дуже сильно, але впритул"],
    ["Всех рядом заносит и замедляет","Everyone nearby slips and slows down","Усіх поруч заносить і сповільнює"],["Толчок и ускорение на 2 секунды","A push and 2 seconds of speed","Поштовх і прискорення на 2 секунди"],
    ["Очень далеко, замедляет вдвое","Very far, slows by half","Дуже далеко, сповільнює вдвічі"],["Струя огня вперёд","A jet of fire forward","Струмінь вогню вперед"],["Электро-волна во все стороны","An electric wave all around","Електрохвиля на всі боки"],
    ["Оглушительное кря: толкает и тормозит","A deafening quack: pushes and slows","Оглушливе кря: штовхає і гальмує"],["Замедляет всех в большом радиусе","Slows everyone in a big radius","Сповільнює всіх у великому радіусі"],
    ["Вблизи: толкает и замедляет","Close: pushes and slows","Зблизька: штовхає і сповільнює"],["Притягивает соперника к себе","Pulls the rival to you","Притягує суперника до себе"],
    ["Сильный вихрь и короткое ускорение","A strong whirl and a short boost","Сильний вихор і коротке прискорення"],["Большая волна вперёд","A big wave forward","Велика хвиля вперед"],
    ["1,5 секунды неуязвим и толкает рядом","1.5 s invulnerable and pushes nearby","1,5 секунди невразливий і штовхає поруч"],["Длинный прыжок-рывок с ударом","A long leap with a hit","Довгий стрибок-ривок з ударом"],
    ["Рывок вперёд, сносит всех на пути","Dash forward, knocks everyone in the way","Ривок уперед, зносить усіх на шляху"],["Хватает и тянет к себе","Grabs and pulls to you","Хапає і тягне до себе"],
  ];
  const col=lang==="en"?1:lang==="uk"?2:0;
  if(!col) return;
  const map=new Map(T.map(r=>[r[0],r[col]]));
  const E=lang==="en";
  // Texts with numbers.
  const P=[
    [/^В игре (\d+) \/ (\d+)$/, E?"Alive $1 / $2":"У грі $1 / $2"],
    [/^Финишировали (\d+) \/ (\d+)$/, E?"Finished $1 / $2":"Фінішували $1 / $2"],
    [/^Финиш (\d+) м$/, E?"Finish $1 m":"Фініш $1 м"],
    [/^Этаж (\d) · Кристалл$/, E?"Floor $1 · Crystal":"Поверх $1 · Кристал"],[/^Этаж (\d) · Лёд$/, E?"Floor $1 · Ice":"Поверх $1 · Лід"],[/^Этаж (\d) · Магма$/, E?"Floor $1 · Magma":"Поверх $1 · Магма"],
    [/^Место (\d+) из (\d+)$/, E?"Place $1 of $2":"Місце $1 з $2"],
    [/^(\d+) игроков$/, E?"$1 players":"$1 гравців"],[/^(\d+) игрока$/, E?"$1 players":"$1 гравці"],
    [/^(.*)(\d+) игроков · сменить ›$/, E?"$1$2 players · change ›":"$1$2 гравців · змінити ›"],
    [/^Сезон 1 · осталось (\d+) дн\.$/, E?"Season 1 · $1 days left":"Сезон 1 · залишилось $1 дн."],
    [/^(\d[\d\s ]*) серебра$/, E?"$1 silver":"$1 срібла"],[/^ серебра$/, E?" silver":" срібла"],
    [/^Ур\.\s*(\d+)\s*·\s*$/, E?"Lv. $1 · ":"Рів. $1 · "],
    [/^Игрок(\d+)$/, E?"Player$1":"Гравець$1"],
    [/^\+ (\d) эпических бойца$/, E?"+ $1 epic fighters":"+ $1 епічні бійці"],
    [/^Нужно ещё (.*) серебра$/, E?"Need $1 more silver":"Потрібно ще $1 срібла"],
    [/^(.+) столкнул (.+)$/, E?"$1 knocked off $2":"$1 зіштовхнув $2"],
  ];
  function base(t){ const m=map.get(t); if(m!==undefined) return m; return undefined; }
  function tr(text){
    const t=text.trim(); if(!t||!/[А-Яа-яЁё]/.test(t)) return null;
    let out=map.get(t);
    // "💥 Толчок — Толкает всех рядом": icon, move name and description.
    if(out===undefined){ const m=t.match(/^(\S+) (.+?) — (.+)$/); if(m&&base(m[2])!==undefined) out=m[1]+" "+base(m[2])+" — "+(base(m[3])??m[3]); }
    if(out===undefined){ const m=t.match(/^(\S+) (.+)$/); if(m&&/\p{Extended_Pictographic}/u.test(m[1])&&base(m[2])!==undefined) out=m[1]+" "+base(m[2]); }
    if(out===undefined){ for(const [re,rep] of P){ if(re.test(t)){ out=t.replace(re,rep); break; } } }
    if(out===undefined) return null;
    return text.replace(t,out);
  }
  function walk(root){
    if(root.nodeType===3){ const n=tr(root.nodeValue); if(n!==null&&n!==root.nodeValue) root.nodeValue=n; return; }
    if(root.nodeType!==1||root.tagName==="SCRIPT"||root.tagName==="STYLE") return;
    for(const a of ["aria-label","placeholder","title"]){ const v=root.getAttribute?.(a); if(v){ const n=tr(v); if(n!==null&&n!==v) root.setAttribute(a,n);} }
    if(root.tagName==="OPTION"){ const n=tr(root.textContent); if(n!==null) root.textContent=n; return; }
    for(const c of root.childNodes) walk(c);
  }
  document.documentElement.lang=lang;
  const start=()=>{
    walk(document.body);
    new MutationObserver(list=>{ for(const m of list){ if(m.type==="characterData") walk(m.target); else m.addedNodes.forEach(walk); } })
      .observe(document.body,{childList:true,subtree:true,characterData:true});
  };
  if(document.body) start(); else document.addEventListener("DOMContentLoaded",start);
})();
