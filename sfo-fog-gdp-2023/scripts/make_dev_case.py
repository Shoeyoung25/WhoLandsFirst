"""Synthetic test case for engine development ONLY (never shown as data)."""
import json, random, math, airportsdata
random.seed(1)
A = airportsdata.load("IATA")
orig = ["LAX","SEA","DEN","ORD","EWR","LAS","PHX","SAN","PDX","BOS","IAD","IAH","DFW","ATL","JFK","SLC","BUR","ONT","SNA","PSP","RNO","BOI","YVR","HNL","MSP","DTW","AUS","MCO"]
car = [("UA","UA",0.45),("OO","UA",0.12),("AS","AS",0.09),("DL","DL",0.08),("AA","AA",0.08),("WN","WN",0.06),("B6","B6",0.04),("F9","F9",0.03),("HA","HA",0.05)]
def gc(a,b):
    r=math.radians; la1,lo1,la2,lo2=map(r,(a['lat'],a['lon'],b['lat'],b['lon']))
    return 3958.8*2*math.asin(math.sqrt(math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2))
S=A["SFO"]; fl=[]; i=0
for k in range(230):
    o=random.choice(orig); op,mkt,_=random.choices(car,weights=[c[2] for c in car])[0]
    d=gc(A[o],S); air=round(20+d*0.118); sarr=random.randint(300,1080); sdep=sarr-air-22
    tail=f"N{k:03d}"
    a={"mkt":mkt,"op":op,"fn":f"{mkt}{100+k}","tail":tail,"org":o,"dst":"SFO","dist":round(d),"s_dep":sdep,"s_arr":sarr,"s_block":air+22,
       "a_dep":sdep+random.randint(0,20),"a_arr":None,"taxi_out":15,"taxi_in":7,"air":air,"cxl":False,"div":False,
       "dly_nas":None,"dly_wx":None,"dly_carrier":None,"dly_late_ac":None}
    o2=random.choice(orig); d2=gc(S,A[o2]); air2=round(20+d2*0.118); sdep2=sarr+random.randint(45,110)
    b={"mkt":mkt,"op":op,"fn":f"{mkt}{600+k}","tail":tail,"org":"SFO","dst":o2,"dist":round(d2),"s_dep":sdep2,"s_arr":sdep2+air2+22,"s_block":air2+22,
       "a_dep":None,"a_arr":None,"taxi_out":15,"taxi_in":7,"air":air2,"cxl":False,"div":False,"dly_nas":None,"dly_wx":None,"dly_carrier":None,"dly_late_ac":None}
    fl+= [a,b]
for j,f in enumerate(fl): f["id"]=j; f["core"]=True
for j in range(0,len(fl),2): fl[j]["next"]=j+1; fl[j+1]["prev"]=j
ap={c:{"lat":A[c]["lat"],"lon":A[c]["lon"],"tz":A[c]["tz"],"country":A[c]["country"],"name":A[c]["name"]} for c in set(orig)|{"SFO"}}
json.dump({"day":"DEV","hub":"SFO","airports":ap,"flights":fl},open("data/build/dev_case.json","w"))
print(len(fl))
