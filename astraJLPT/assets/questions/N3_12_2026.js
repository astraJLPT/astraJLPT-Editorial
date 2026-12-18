globalThis.AstraPaperExport = {"unit":"N3_12_2026","version":"38f5a4016675e7754738","sections":[{"id":"vocab-s03","instructions":"問題3 （　）に入れるのに最もよいものを、1・2・3・4から一つえらびなさい。","groups":[{"context":[],"questions":[{"id":"vocab-q016","number":"16","stem":"高橋さんの部屋のドアを何度も（　）が、返事がなかった。","options":["たたいた","ふいた","なでた","つつんだ"],"key":1},{"id":"vocab-q018","number":"18","stem":"本屋に行くとき、（　）郵便局に寄って、手紙を出してくれない？","options":["ついでに","どうせ","いまにも","もしも"],"key":1},{"id":"vocab-q020","number":"20","stem":"ポケットに（　）があいていたので、中に入れていたお金が落ちてしまった。","options":["傷","穴","跡","陰"],"key":2},{"id":"vocab-q022","number":"22","stem":"ここに書いてあることだけではよくわからないので、もう少し（　）説明してほしいです。","options":["したしく","きびしく","珍しく","詳しく"],"key":4},{"id":"vocab-q024","number":"24","stem":"安い材料を使っても、作り方を（　）すれば、おいしい料理が作れる。","options":["世話","工夫","活用","歓迎"],"key":2}]}]},{"id":"reading-s02","instructions":"問題2 つぎの文の<u> ★ <\/u>に入る最もよいものを、1・2・3・4から一つえらびなさい。","groups":[{"context":[],"questions":[{"id":"reading-q014","number":"14","stem":"定休日は毎週火曜日です。火曜日 _ _ ★ _ は営業します。","options":["の","が","祝日","場合"],"key":1,"star":{"order":null,"star_position":3}},{"id":"reading-q015","number":"15","stem":"先週の日曜日は私は _ _ ★ _ 、前から娘が欲しがっていた時計を買いに行った。","options":["もうすぐ","のために","娘","二十歳になる"],"key":3,"star":{"order":null,"star_position":3}},{"id":"reading-q016","number":"16","stem":"そろそろ新入社員の歓迎会のお店を予約したほうがいいですね。全員が _ _ ★ _ 入れるところを探さないといけないですね。","options":["とすると","お店は","30人ぐらい","参加する"],"key":2,"star":{"order":null,"star_position":3}},{"id":"reading-q017","number":"17","stem":"昨日の夜、突然雨が _ _ ★ _ 遅くなってしまった。","options":["やむまで","家に帰るのが","降ってきたので","駅で待っていたら"],"key":4,"star":{"order":null,"star_position":3}},{"id":"reading-q018","number":"18","stem":"先週出張で、有名なお寺のある街に泊まった。 ★ _ _ _ 、時間がなくて見に行けなかった。","options":["せっかく","と思ったが","見て帰りたい","近くまできたのだから"],"key":1,"star":{"order":null,"star_position":1}}]}]}]};
// Cached readers still load grading keys from an external script.
function matchingReaderQuestions(shared) {
  const script = document.getElementById('question-data');
  if (shared?.version && shared.version === script?.dataset.questionVersion) return true;

  if (!document.getElementById('question-reload')) {
    for (const control of document.querySelectorAll('.answer-radio, [data-grade]')) control.disabled = true;
    const notice = document.createElement('p');
    notice.id = 'question-reload';
    notice.setAttribute('role', 'alert');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Reload paper';
    button.addEventListener('click', () => location.reload());
    notice.append('This paper and its answer data are from different versions. Reload before answering. ', button);
    document.querySelector('.reader-subbar').after(notice);
  }
  return false;
}

if (typeof document !== 'undefined' && document.getElementById('question-data') &&
    !matchingReaderQuestions(globalThis.AstraQuestions)) globalThis.AstraQuestions = null;
