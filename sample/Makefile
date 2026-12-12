# Cross-builds the thermostat tests for a QNX 8.0 x86_64 target.
# Needs the QNX SDP 8.0 environment: source ~/qnx800/qnxsdp-env.sh
CC = qcc -Vgcc_ntox86_64
CXX = q++ -Vgcc_ntox86_64_cxx
CFLAGS = -g -Wall -Wextra -Isrc
CXXFLAGS = $(CFLAGS) -std=gnu++17

build/thermostat_test: build/thermostat.o build/thermostat_test.o
	$(CXX) -o $@ $^ -lgtest -lregex -lslog2

build/thermostat.o: src/thermostat.c src/thermostat.h | build
	$(CC) $(CFLAGS) -c -o $@ $<

build/thermostat_test.o: test/thermostat_test.cpp src/thermostat.h | build
	$(CXX) $(CXXFLAGS) -c -o $@ $<

build:
	mkdir -p build

clean:
	rm -rf build

.PHONY: clean
