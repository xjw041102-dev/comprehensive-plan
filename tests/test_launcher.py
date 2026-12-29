"""Run in a temporary directory on an OS-assigned loopback port."""
import json
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import Mock, patch

import history_ai
import start

PACKET = {'query':'食品市集', 'sources':[{'id':'H1','date':'2025-10-12','text':'食品市集划分摊位','completed':True}]}


class DesktopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = TemporaryDirectory()
        cls.server = ThreadingHTTPServer(('127.0.0.1',0), start.Handler)
        cls.server.host = '127.0.0.1:' + str(cls.server.server_port)
        cls.server.folder = Path(cls.tmp.name)
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()
        cls.tmp.cleanup()

    def setUp(self):
        self.server.local_model = None

    def call(self, path='/api/history/suggest', packet=PACKET, **extra):
        headers = {'Origin':'http://' + self.server.host, 'X-Plan-Desktop':start.ID, 'Content-Type':'application/json'}
        headers.update(extra)
        conn = HTTPConnection('127.0.0.1', self.server.server_port,timeout=5)
        try:
            conn.request('GET' if packet is None else 'POST',path,None if packet is None else json.dumps(packet),headers)
            response = conn.getresponse()
            self.assertEqual(response.headers['Cache-Control'],'no-store')
            return response.status, json.loads(response.read())
        finally:
            conn.close()

    def test_closed_tab_during_desktop_reply(self):
        # A tab may close as soon as the online event starts a backup status check.
        for error in (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            for writes in (1, 2):
                with self.subTest(error=error, writes=writes):
                    h = start.Handler.__new__(start.Handler)
                    h.server, h.path = self.server, '/api/desktop'
                    h.headers = {'Host': self.server.host}
                    h.request_version, h.requestline = 'HTTP/1.1', 'GET /api/desktop HTTP/1.1'
                    h.wfile, h.close_connection = Mock(), False
                    h.wfile.write.side_effect = [None] * (writes - 1) + [error()]
                    h.do_GET()
                    self.assertTrue(h.close_connection)
                    self.assertEqual(h.wfile.write.call_count, writes)

    def test_backup_error_still_reaches_the_browser(self):
        with patch.object(start, 'current', side_effect=OSError('unavailable')):
            self.assertEqual(self.call('/api/desktop', None)[0], 503)
        self.assertEqual(self.call('/api/desktop', None)[0], 200)

    def test_off_by_default(self):
        with patch.object(history_ai,'generate') as model:
            self.assertIsNone(self.call('/api/desktop',None)[1]['localModel'])
            self.assertEqual(self.call()[0],404)
            model.assert_not_called()

    def test_origin_and_request_limits(self):
        self.server.local_model='demo:1b'
        with patch.object(history_ai,'generate') as model:
            self.assertEqual(self.call(Origin='https://other.invalid')[0],403)
            self.assertEqual(self.call(**{'Content-Type':'text/plain'})[0],403)
            self.assertEqual(self.call(**{'X-Plan-Desktop':'missing'})[0],403)
            self.assertEqual(self.call(packet={'query':'x'*17000})[0],413)
            with start.INFERENCE:
                self.assertEqual(self.call()[0],429)
            model.assert_not_called()

    def test_success_uses_only_configured_model_and_does_not_create_a_backup(self):
        self.server.local_model='demo:1b'
        self.assertEqual(self.call('/api/desktop',None)[1]['localModel'],'demo:1b')
        out = {'next_step':'核实摊位数量','citations':[{'id':'H1','quote':'食品市集划分摊位'}]}
        with patch.object(history_ai,'generate',return_value=out) as model:
            self.assertEqual(self.call(),(200,out))
            model.assert_called_once_with('demo:1b',PACKET)
        self.assertEqual(list(self.server.folder.iterdir()),[])

    def test_failures_leave_the_service_usable(self):
        self.server.local_model='demo:1b'
        for exc,code in [(history_ai.Unavailable,503),(history_ai.Ungrounded,422),(ValueError,400)]:
            with patch.object(history_ai,'generate',side_effect=exc('not-for-display')):
                status, reply = self.call()
                self.assertEqual(status,code)
                self.assertNotIn('not-for-display',str(reply))
                # The client may finish reading just before the handler's finally block.
                self.assertTrue(start.INFERENCE.acquire(timeout=1), 'inference lock not released')
                start.INFERENCE.release()
        self.assertEqual(self.call('/api/desktop',None)[0],200)
