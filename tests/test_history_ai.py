"""Deterministic boundary checks. No Ollama service, network access or personal plans required."""
import json
import unittest
from unittest.mock import patch
import history_ai as ai

MODEL = 'local-demo:1b'
DATA = {'query':'展览下一步怎么做', 'sources':[
    {'id':'H1', 'date':'2026-04-09', 'text':'确认展览场地', 'completed':True},
    {'id':'H3', 'date':'2026-04-12', 'text':'展览物料已交付打样', 'completed':False}]}
GOOD = {'next_step':'向印刷店确认打样进度。','source':'H3'}
INFO = {'model_info':{'general.architecture':'fixture'}}


class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.rows = ai.evidence(DATA)[1]

    def test_only_named_local_models(self):
        self.assertEqual(ai.local_model('qwen3.5:4b'),'qwen3.5:4b')
        for name in ('', 'm', 'a:cloud', 's-Cloud:abc', 'https://model:123', 'm:a\n', [], '../../m:a'):
            with self.assertRaises(ValueError):
                ai.local_model(name)

    def test_minimal_payload(self):
        for payload in ({}, [], {**DATA, 'model':'external'}, {**DATA, 'notes':'unrelated'},
                        {**DATA,'query':'\u2066hidden'}, {**DATA,'sources':[]},
                        {**DATA,'sources':DATA['sources']*2}, {**DATA,'sources':DATA['sources']*3}):
            with self.assertRaises(ValueError):
                ai.evidence(payload)
        for field in ({'id':'H9'}, {'id':2}, {'date':'2026-02-29'}, {'completed':'true'},
                      {'text':'x'*201}, {'metadata':'no'}, {'text':'oops\n'}):
            with self.assertRaises(ValueError):
                ai.evidence({**DATA,'sources':[{**DATA['sources'][0],**field}]})

    def test_refuses_unverified_model_before_sending_evidence(self):
        for info in ({}, {'model_info':[]}, {**INFO,'remote_host':'invalid'}, {**INFO,'remote_model':'alias'}):
            with patch.object(ai,'_post',return_value=info) as send:
                with self.assertRaises(ai.Unavailable):
                    ai.generate(MODEL,DATA)
                send.assert_called_once_with('/api/show',{'model':MODEL},5,2_000_000)

    def test_request_has_no_tools_and_only_selected_sources(self):
        reply = {'done':True,'message':{'content':json.dumps(GOOD)}}
        with patch.object(ai,'_post',side_effect=[INFO,reply]) as send:
            result = ai.generate(MODEL,DATA)
            self.assertEqual(result['next_step'],GOOD['next_step'])
            self.assertEqual(result['citations'],[{'id':'H3','quote':'展览物料已交付打样'}])
            path, req, *_ = send.call_args.args
            self.assertEqual(path,'/api/chat')
            self.assertNotIn('tools',req)
            self.assertEqual(req['model'],MODEL)
            self.assertFalse(req['stream'])
            sources = json.loads(req['messages'][1]['content'])['sources']
            self.assertEqual(list(sources),['H1','H3'])
            self.assertEqual(sources['H3']['status'],'当日未勾选')
            self.assertEqual(sources['H1']['status'],'已勾选')
            self.assertEqual(req['format']['properties']['source']['enum'],['H1','H3','none'])

    def test_rejects_bad_or_missing_citations(self):
        for key in (None, '', 'H2', 'none', ['H3'], {'id':'H3','quote':'假引文'}):
            with self.assertRaises(ai.Ungrounded):
                ai.validate_answer({**GOOD,'source':key},self.rows)
        with self.assertRaises(ai.Ungrounded):
            ai.validate_answer({**GOOD,'quote':'伪造原文'},self.rows)

    def test_rejects_incomplete_responses_and_unverified_extra_fields(self):
        for answer in (None, [], {}, {**GOOD,'changes':[]}, {**GOOD,'next_step':'[H8]'}, {**GOOD,'next_step':'任务未完成'},
                       {**GOOD,'next_step':'去参加昨天的活动'},
                       {**GOOD,'next_step':'http://invalid'}, {**GOOD,'next_step':'<b>test</b>'}):
            with self.assertRaises(ai.Ungrounded):
                ai.validate_answer(answer,self.rows)
        for reply in ({}, {'done':True,'done_reason':'length'}, {'done':True,'message':{'content':'bad json'}}):
            with patch.object(ai,'_post',side_effect=[INFO,reply]):
                with self.assertRaises(ai.Ungrounded):
                    ai.generate(MODEL,DATA)

    def test_explicit_abstention(self):
        answer = {'next_step':'','citations':[]}
        self.assertEqual(ai.validate_answer({'source':'none','next_step':''},self.rows),answer)


if __name__ == '__main__':
    unittest.main()
