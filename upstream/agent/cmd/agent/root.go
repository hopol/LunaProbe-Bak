package agent

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"
	"github.com/spf13/viper"
)

var (
	cfgFile string
	rootCmd = &cobra.Command{
		Use:   "luna-agent",
		Short: "LunaProbe Agent - 系统监控客户端",
		Long: `LunaProbe Agent 是一个系统监控客户端，用于收集系统信息并上报到监控服务器。
它可以收集 CPU、内存、磁盘、网络等系统信息，并定期上报到指定的服务器。`,
	}
)

// Execute 执行根命令
func Execute() error {
	return rootCmd.Execute()
}

func init() {
	cobra.OnInitialize(initConfig)

	rootCmd.PersistentFlags().StringVar(&cfgFile, "config", "", "配置文件路径 (默认为 $HOME/.luna-agent.yaml)")
	rootCmd.PersistentFlags().String("server", "", "监控服务器地址（例如:https://monitor.example.com）")
	rootCmd.PersistentFlags().String("token", "", "Agent 注册令牌")
	rootCmd.PersistentFlags().StringSlice("devices", []string{}, "指定监控的硬盘设备列表 (例如: /dev/sda1,/dev/sdb1)")
	rootCmd.PersistentFlags().StringSlice("interfaces", []string{}, "指定监控的网络接口列表 (例如: eth0,wlan0)")
	rootCmd.PersistentFlags().IntP("interval", "i", 60, "数据采集和上报间隔（秒）")
	rootCmd.PersistentFlags().StringP("proxy", "p", "", "HTTP代理服务器地址（例如：http://proxy.example.com:8080）")

	viper.BindPFlag("interval", rootCmd.PersistentFlags().Lookup("interval"))
	viper.BindPFlag("proxy", rootCmd.PersistentFlags().Lookup("proxy"))
	viper.BindPFlag("server", rootCmd.PersistentFlags().Lookup("server"))
	viper.BindPFlag("token", rootCmd.PersistentFlags().Lookup("token"))
	viper.BindPFlag("devices", rootCmd.PersistentFlags().Lookup("devices"))
	viper.BindPFlag("interfaces", rootCmd.PersistentFlags().Lookup("interfaces"))
}

func initConfig() {
	if cfgFile != "" {
		// 使用指定的配置文件
		viper.SetConfigFile(cfgFile)
	} else {
		// 查找用户主目录
		home, err := os.UserHomeDir()
		if err != nil {
			fmt.Println("错误: 无法获取用户主目录:", err)
			os.Exit(1)
		}

		// 旧版配置仅在没有新配置时使用，显式指定的 --config 始终优先。
		viper.AddConfigPath(home)
		name := ".luna-agent"
		if _, err := os.Stat(filepath.Join(home, name+".yaml")); os.IsNotExist(err) {
			if _, err := os.Stat(filepath.Join(home, ".xugou-agent.yaml")); err == nil {
				name = ".xugou-agent"
			}
		}
		viper.SetConfigName(name)
		viper.SetConfigType("yaml")
	}

	// 读取环境变量
	for _, key := range []string{"server", "token", "interval", "proxy", "devices", "interfaces"} {
		suffix := strings.ToUpper(key)
		if err := viper.BindEnv(key, "LUNA_"+suffix, "XUGOU_"+suffix); err != nil {
			fmt.Fprintln(os.Stderr, "绑定环境变量失败:", err)
			os.Exit(1)
		}
	}

	// 如果找到配置文件，则读取它
	if err := viper.ReadInConfig(); err == nil {
		fmt.Println("使用配置文件:", viper.ConfigFileUsed())
	} else {
		if _, ok := err.(viper.ConfigFileNotFoundError); !ok {
			fmt.Println("警告: 配置文件读取错误:", err)
		}
	}
}
