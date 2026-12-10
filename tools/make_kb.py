import json, csv, sys, re
src = sys.argv[1]; out = sys.argv[2]
d = json.load(open(src + '/knowledge_base.json', encoding='utf-8'))
CATS = [
 ("money", "生活困難・急難救助", ["SA"]),
 ("elder", "長輩福利", ["EL"]),
 ("disab", "身心障礙", ["DS"]),
 ("health", "健保・國民年金", ["HI", "NP"]),
 ("comm", "社區・關懷據點", ["CD"]),
 ("contact", "電話・地址・找誰問", ["OFF", "EXT", "REF"]),
]
def cat_of(i):
    p = i.split('-')[0]
    for k, _, ps in CATS:
        if p in ps: return k
docs = []
for doc in d['documents']:
    docs.append({"id": doc['doc_id'], "name": doc['name'], "cat": cat_of(doc['doc_id']),
      "updated": doc['version'].get('source_data_updated', ''), "status": doc['version'].get('status', ''),
      "src": doc.get('source_urls', []),
      "chunks": [{"id": c['chunk_id'], "sec": c['section'], "text": c['content']} for c in doc['chunks']]})
o = d['meta']['office']
docs.append({"id": "OFF", "name": "信義區公所社會課 地址、電話、上班時間", "cat": "contact", "updated": "", "status": "", "src": [o['來源']],
  "chunks": [{"id": "OFF-01", "sec": "聯絡資訊", "text": f"機關：{o['名稱']}\n地址：{o['地址']}\n總機：{o['總機']}\n傳真：{o['傳真']}\n上班時間：{o['上班時間']}"}]})
src_ext = d['extensions_source'].split('（')[0]
docs.append({"id": "EXT", "name": "社會課各業務分機", "cat": "contact", "updated": "", "status": "", "src": [src_ext],
  "chunks": [{"id": "EXT-01", "sec": "分機表", "text": "總機 02-2723-9777，再轉以下分機：\n" + "\n".join(f"{e['業務']}：分機 {e['分機']}" for e in d['extensions'])}]})
refs = d['referrals']
docs.append({"id": "REF", "name": "不是區公所辦的事，要找哪個單位", "cat": "contact", "updated": "", "status": "", "src": [],
  "chunks": [{"id": f"REF-{i+1:02d}", "sec": r['問題類型'], "text": f"{r['問題類型']} → 由「{r['權責單位']}」負責；聯絡方式：{r['聯絡方式'] or '（未取得）'}" + (f"（相關項目 {r['對應項目']}）" if r['對應項目'] else ""), "rel": r['對應項目']} for i, r in enumerate(refs)]})
ca = d['community_associations']
rows = ca['rows']
docs.append({"id": "CA", "name": "信義區社區發展協會名冊", "cat": "comm", "updated": "115/08/24", "status": "", "src": [],
  "chunks": [{"id": f"CA-{i//10+1:02d}", "sec": "社區發展協會名冊", "text": "\n".join(f"{r['名稱']}（負責里：{r['組織區域(里)']}）地址：{r['會址(臺北市信義區)']}，電話：{r['電話']}" for r in rows[i:i+10])} for i in range(0, len(rows), 10)]})
faqs = []
for r in csv.DictReader(open(src + '/faq_seed.csv', encoding='utf-8-sig')):
    faqs.append({"q": r['問題'], "doc": r['對應項目'].split()[0], "sec": r['答案依據段落'], "a": r['答案（草稿）'], "url": r['來源網址']})
for f in faqs: f['cat'] = cat_of(f['doc'])
kb = {"retrieved": d['meta']['retrieved'], "cats": [{"key": k, "name": n} for k, n, _ in CATS], "docs": docs, "faqs": faqs}
json.dump(kb, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(docs), len(faqs), sum(len(x['chunks']) for x in docs))
