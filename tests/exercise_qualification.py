"""Exercise the exact-count qualification on localhost or restricted Atlas preview."""

import argparse
from decimal import Decimal, ROUND_HALF_UP
import json
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen


def count_range(size, shown):
    value = Decimal(shown)
    unit = Decimal(1).scaleb(value.as_tuple().exponent)
    counts = [n for n in range(size + 1)
              if (Decimal(n) / size).quantize(unit, rounding=ROUND_HALF_UP) == value]
    return (counts[0], counts[-1]) if counts else (1, 0)


def answers(page):
    questions = re.findall(r"<fieldset><legend>Table (\d+)</legend>(.*?)</fieldset>",page,re.S)
    assert len(questions) == 10
    attempt = re.search(r'name="attempt" value="([^"]+)"',page)[1]
    result = {"attempt":attempt}
    for number, html in questions:
        groups = [(int(n),p) for n,p in re.findall(r"<tr><td>(\d+)</td><td>([0-9.]+)</td></tr>",html)]
        size = sum(n for n,_ in groups)
        lower, upper = zip(*(count_range(n,p) for n,p in groups))
        low, high = sum(lower), sum(upper)
        pooled = re.search(r"Reported pooled proportion ([0-9.]+)</p>",html)[1]
        pmin,pmax = count_range(size,pooled)
        suffix = str(int(number)-1)
        result["min"+suffix],result["max"+suffix] = low,high
        result["compatible"+suffix] = "yes" if max(pmin,low) <= min(pmax,high) else "no"
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin",required=True)
    parser.add_argument("--secrets",type=Path)
    args=parser.parse_args()
    origin=args.origin.rstrip("/")
    assert urlsplit(origin).hostname in ("localhost","127.0.0.1","xeroth-atlas-preview.graham-8a8.workers.dev")
    headers={"Origin":origin, "User-Agent":"Atlas-Qualification-Exercise/1","Accept":"application/json"}
    if args.secrets:
        headers["x-atlas-preview"]=json.loads(args.secrets.read_bytes())["PREVIEW_KEY"]
    def call(path,data=None,key=None,expected=200):
        h={**headers, **({"authorization":"Bearer "+key} if key else {})}
        req=Request(origin+path,headers=h,data=urlencode(data).encode() if data is not None else None)
        try:
            response=urlopen(req,timeout=30)
        except HTTPError as e:
            response=e
        with response:
            text=response.read().decode()
            assert response.status==expected,(path,response.status,text[:240])
            return text
    a,b=[json.loads(call("/actions/register",{"credit":"Numerical qualification rehearsal"}))["personal_key"] for _ in (1,2)]
    route="/review-desk/qualification"
    call(route,{"previous":""},expected=401)
    form=call(route,{"previous":""},a)
    assert form==call(route,None,a)
    first=answers(form)
    call(route,first,b,404)
    call(route,{"attempt":first["attempt"]},a,422)
    below={**first,"min0":999999,"min1":999999}
    assert "8/10" in call(route,below,a)
    call(route,first,a,409)
    second=answers(call(route,{"previous":first["attempt"]},a))
    assert second["attempt"]!=first["attempt"]
    passed={**second,"max0":999999}
    report=call(route,passed,a)
    assert "9/10" in report and report==call(route,passed,a)
    assert json.loads(call("/api/v1/account",key=a))["role"]=="contributor"
    assert "Receipt" not in call(route,None,b)
    receipt=re.search(r"Receipt <code>([a-f0-9]{64})</code>",report)[1]
    print(json.dumps({"failed_score":8,"passed_score":9,"receipt":receipt,"account_role":"contributor"}))


if __name__=="__main__":
    main()
