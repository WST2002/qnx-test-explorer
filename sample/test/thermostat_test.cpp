#include <errno.h>
#include <gtest/gtest.h>
#include <sys/neutrino.h>
#include <thread>
#include <unistd.h>

#include "thermostat.h"

namespace {

class ThermostatTest : public ::testing::Test {
protected:
    thermostat_t thermostat{};

    void SetUp() override { thermostat_init(&thermostat, 19000, 21000); }
};

TEST_F(ThermostatTest, HeaterTurnsOnBelowLowLimit)
{
    EXPECT_EQ(1, thermostat_update(&thermostat, 18500));
}

TEST_F(ThermostatTest, HeaterTurnsOffAboveHighLimit)
{
    thermostat_update(&thermostat, 18500);
    EXPECT_EQ(0, thermostat_update(&thermostat, 21500));
}

TEST_F(ThermostatTest, HeaterStaysOnInsideBand)
{
    thermostat_update(&thermostat, 18500);
    EXPECT_EQ(1, thermostat_update(&thermostat, 20000));
}

class ThermostatServerTest : public ThermostatTest {
protected:
    int chid = -1;
    int coid = -1;
    std::thread server;

    void SetUp() override
    {
        ThermostatTest::SetUp();
        chid = ChannelCreate(0);
        ASSERT_NE(-1, chid);
        coid = ConnectAttach(0, getpid(), chid, _NTO_SIDE_CHANNEL, 0);
        ASSERT_NE(-1, coid);
        server = std::thread([this] { thermostat_serve(&thermostat, chid); });
    }

    void TearDown() override
    {
        MsgSendPulse(coid, -1, _PULSE_CODE_MINAVAIL, 0);
        server.join();
        ConnectDetach(coid);
        ChannelDestroy(chid);
    }
};

TEST_F(ThermostatServerTest, RepliesToAReadingOverMessagePassing)
{
    thermostat_msg_t msg = {THERMOSTAT_MSG_READING, 18000};
    thermostat_reply_t reply = {0};
    ASSERT_EQ(0, MsgSend(coid, &msg, sizeof(msg), &reply, sizeof(reply)));
    EXPECT_EQ(1, reply.heater_on);
}

TEST_F(ThermostatServerTest, RejectsAnUnknownMessageType)
{
    thermostat_msg_t msg = {static_cast<uint16_t>(THERMOSTAT_MSG_READING + 1), 0};
    errno = 0;
    EXPECT_EQ(-1, MsgSend(coid, &msg, sizeof(msg), nullptr, 0));
    EXPECT_EQ(ENOSYS, errno);
}

// Sends to a channel that nobody receives on, so the test thread stays SEND-blocked.
// Disabled by default: run it on purpose to see what a hung test looks like.
TEST(ThermostatHangTest, DISABLED_WaitsForAServerThatNeverReplies)
{
    int chid = ChannelCreate(0);
    int coid = ConnectAttach(0, getpid(), chid, _NTO_SIDE_CHANNEL, 0);
    thermostat_msg_t msg = {THERMOSTAT_MSG_READING, 18000};
    thermostat_reply_t reply = {0};
    EXPECT_EQ(0, MsgSend(coid, &msg, sizeof(msg), &reply, sizeof(reply)));
}

}  // namespace

int main(int argc, char **argv)
{
    ::testing::InitGoogleTest(&argc, argv);
    thermostat_log_init();
    return RUN_ALL_TESTS();
}
